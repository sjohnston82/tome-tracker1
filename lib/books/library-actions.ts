import { syncLoan, touchesLoan } from './loans';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { retryTransaction } from '@/lib/transaction-retry';
import { libraryPatchData, libraryPatchSchema } from './personal-details';
import { z } from 'zod';

export class LibraryActionError extends Error { constructor(message: string, public status = 409) { super(message); } }
export const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('patch'), books: z.array(z.object({ id: z.string().uuid(), updatedAt: z.iso.datetime() }).strict()).min(1).max(200), changes: libraryPatchSchema }).strict(),
  z.object({ action: z.literal('remove'), id: z.string().uuid(), updatedAt: z.iso.datetime() }).strict(),
  z.object({ action: z.literal('undo'), token: z.string().uuid() }).strict(),
]);
const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value));
export async function recordUndo(tx: Prisma.TransactionClient, userId: string, kind: string, payload: unknown) {
  // Bound retention of personal details and deleted-book recovery snapshots.
  await tx.undoAction.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  const row = await tx.undoAction.create({ data: { userId, kind, payload: json(payload), expiresAt: new Date(Date.now() + 10 * 60_000) } });
  return { token: row.id, expiresAt: row.expiresAt.toISOString() };
}
export async function libraryAction(userId: string, input: z.infer<typeof actionSchema>) {
  return retryTransaction(() => prisma.$transaction(async tx => {
    if (input.action === 'undo') return revertAction(tx, userId, input.token);
    if (input.action === 'remove') {
      const book = await tx.book.findFirst({ where: { id: input.id, userId }, include: { author: true, readingSessions: { include: { logs: true, timeEntries: true } }, contents: true } });
      if (!book) throw new LibraryActionError('Book not found.', 404);
      if (book.updatedAt.toISOString() !== input.updatedAt) throw new LibraryActionError('This book changed elsewhere. Refresh before removing it.');
      const undo = await recordUndo(tx, userId, 'remove-book', { book });
      await tx.book.delete({ where: { id: book.id, userId } });
      if (!await tx.book.count({ where: { authorId: book.authorId, userId } })) await tx.author.delete({ where: { id: book.authorId, userId } });
      return { removed: true, undo };
    }
    const ids = input.books.map(book => book.id);
    if (new Set(ids).size !== ids.length) throw new LibraryActionError('Select each book only once.', 400);
    const books = await tx.book.findMany({ where: { userId, id: { in: ids } } });
    if (books.length !== ids.length) throw new LibraryActionError('One or more books are unavailable.', 404);
    if (books.some(book => input.books.find(row => row.id === book.id)!.updatedAt !== book.updatedAt.toISOString())) throw new LibraryActionError('A selected book changed elsewhere. Refresh before applying changes.');
    if (input.changes.purchasePrice != null && !input.changes.currency) throw new LibraryActionError('Choose a currency for the price.', 400);
    const changes = libraryPatchData(input.changes);
    const loansBefore = touchesLoan(changes) ? await tx.loan.findMany({ where: { userId, bookKey: { in: ids } } }) : null;
    const updated = [];
    for (const book of books) {
      if (changes.readingStatus && changes.readingStatus !== book.readingStatus && [changes.readingStatus, book.readingStatus].some(status => ['PAUSED', 'DNF'].includes(status)) && await tx.readingSession.findFirst({ where: { bookId: book.id, finishedAt: null, finishedOn: null } })) throw new LibraryActionError('Use Reading progress to pause, stop or resume a tracked read.');
      if (changes.loanedAt && !('loanedTo' in changes ? changes.loanedTo : book.loanedTo)) throw new LibraryActionError('A loan date requires a borrower.', 400);
      if (('purchasePrice' in changes ? changes.purchasePrice : book.purchasePrice) != null && !('currency' in changes ? changes.currency : book.currency)) throw new LibraryActionError('A recorded price requires a currency.', 400);
      if (touchesLoan(changes)) await syncLoan(tx, book, changes);
      updated.push(await tx.book.update({ where: { id: book.id, userId }, data: { ...changes, updatedAt: new Date(Math.max(Date.now(), book.updatedAt.getTime() + 1)) }, include: { author: true } }));
    }
    const undo = await recordUndo(tx, userId, 'patch-books', { ...(loansBefore ? { loansBefore, loanBookKeys: ids } : {}), before: books.map(book => ({ id: book.id, values: Object.fromEntries(Object.keys(changes).map(key => [key, book[key as keyof typeof book]])) })), after: updated.map(book => ({ id: book.id, updatedAt: book.updatedAt.toISOString() })) });
    return { books: updated, undo };
  }, { isolationLevel: 'Serializable', timeout: 20000 }));
}

async function revertAction(tx: Prisma.TransactionClient, userId: string, token: string) {
  const row = await tx.undoAction.findFirst({ where: { id: token, userId } });
  if (!row) throw new LibraryActionError('Undo is unavailable.', 404);
  if (row.revertedAt) return { undone: true };
  if (row.expiresAt < new Date()) throw new LibraryActionError('The undo window has expired.');
  // Payloads are produced by these transactions, never accepted from the client.
  const payload = row.payload as any;
  if (row.kind === 'patch-books') {
    for (const after of payload.after) {
      const book = await tx.book.findFirst({ where: { id: after.id, userId } });
      if (!book || book.updatedAt.toISOString() !== after.updatedAt) throw new LibraryActionError('A book changed after this action. Undo would overwrite a newer change.');
    }
    if (payload.loansBefore) { await tx.loan.deleteMany({ where: { userId, bookKey: { in: payload.loanBookKeys } } }); if (payload.loansBefore.length) await tx.loan.createMany({ data: payload.loansBefore }); }
    for (const before of payload.before) {
      const after = payload.after.find((entry: any) => entry.id === before.id);
      await tx.book.update({ where: { id: before.id, userId }, data: { ...before.values, updatedAt: new Date(Math.max(Date.now(), new Date(after.updatedAt).getTime() + 1)) } });
    }
  } else if (row.kind === 'remove-book') {
    const { author, readingSessions, contents, ...book } = payload.book;
    if (book.userId !== userId || author.userId !== userId) throw new LibraryActionError('Undo is unavailable.');
    const workIds = [...new Set([book.workId, ...contents.map((entry: any) => entry.workId)].filter(Boolean))] as string[];
    if (await tx.work.count({ where: { id: { in: workIds }, userId } }) !== workIds.length) throw new LibraryActionError('A linked work changed. Restore cannot safely continue.');
    const duplicate = await tx.book.findFirst({ where: { userId, OR: [{ id: book.id }, ...(book.isbn13 ? [{ isbn13: book.isbn13 }] : []), ...(book.importKey ? [{ importKey: book.importKey }] : [])] } });
    if (duplicate) throw new LibraryActionError('A matching edition was added since removal. Review it before restoring.');
    const existingAuthor = await tx.author.findFirst({ where: { userId, OR: [{ id: book.authorId }, { name: author.name }] } });
    const restoredAuthor = existingAuthor ?? await tx.author.create({ data: { ...author, userId } });
    await tx.book.create({ data: { ...book, authorId: restoredAuthor.id, updatedAt: new Date(Math.max(Date.now(), new Date(book.updatedAt).getTime() + 1)) } });
    await tx.loan.updateMany({ where: { userId, bookKey: book.id, bookId: null }, data: { bookId: book.id } });
    await tx.journalEntry.updateMany({ where: { userId, bookKey: book.id, bookId: null }, data: { bookId: book.id } });
    if (contents.length) await tx.bookContent.createMany({ data: contents });
    for (const { logs, timeEntries, ...session } of readingSessions) { await tx.readingSession.create({ data: session }); await tx.readingReflection.updateMany({ where: { userId, readKey: session.id, sessionId: null }, data: { sessionId: session.id } }); await tx.journalEntry.updateMany({ where: { userId, sessionKey: session.id, sessionId: null }, data: { sessionId: session.id } }); if (timeEntries?.length) await tx.readingTime.createMany({ data: timeEntries }); if (logs.length) await tx.readingLog.createMany({ data: logs }); }
  } else if (row.kind === 'purchase') {
    const book = await tx.book.findFirst({ where: { id: payload.bookId, userId }, include: { _count: { select: { readingSessions: true } } } });
    if (!book || book.updatedAt.toISOString() !== payload.updatedAt || book._count.readingSessions) throw new LibraryActionError('This copy changed after purchase. Undo would lose newer details or reading history.');
    if (payload.wishlist && await tx.wishlistItem.findFirst({ where: { userId, OR: [{ identity: payload.wishlist.identity }, ...(payload.wishlist.isbn13 ? [{ isbn13: payload.wishlist.isbn13 }] : [])] } })) throw new LibraryActionError('The wishlist already has this book. Refresh before continuing.');
    await tx.book.delete({ where: { id: book.id, userId } });
    if (payload.wishlist) await tx.wishlistItem.create({ data: { ...payload.wishlist, userId, version: payload.wishlist.version + 1 } });
  } else throw new LibraryActionError('Unsupported undo action.');
  await tx.undoAction.update({ where: { id: token, userId }, data: { revertedAt: new Date() } });
  return { undone: true };
}
