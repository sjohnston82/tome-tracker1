// @vitest-environment node
import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { actionSchema, libraryAction } from '@/lib/books/library-actions';
import { purchaseWishlist, saveWishlist } from '@/lib/wishlist/service';
import { wishlistInput } from '@/lib/wishlist/validation';
import { exportBackup, restoreBackup } from '@/lib/backup/service';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Quality-of-life tests require an explicitly enabled disposable localhost database.');
const users: string[] = []; let owner: string, other: string;
beforeEach(async () => { owner = (await prisma.user.create({ data: { email: `qol-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } })).id; other = (await prisma.user.create({ data: { email: `qol-other-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } })).id; users.push(owner, other); });
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect(); });
async function copy(userId = owner, title = 'A Test Book') {
  const author = await prisma.author.upsert({ where: { userId_name: { userId, name: 'Test Writer' } }, create: { userId, name: 'Test Writer' }, update: {} });
  return prisma.book.create({ data: { userId, authorId: author.id, title, source: 'MANUAL', readingStatus: 'UNREAD', coverLocked: true } });
}
const receipt = (value: unknown) => (value as { undo: { token: string } }).undo.token;
const undo = (token: string, userId = owner) => libraryAction(userId, { action: 'undo', token });
describe('safe library actions and copy details', () => {
  it('saves shelf, edition, price, notes and loan data, supports returns, and round-trips all fields through backups', async () => {
    let book = await copy();
    await libraryAction(owner, { action: 'patch', books: [{ id: book.id, updatedAt: book.updatedAt.toISOString() }], changes: { shelfLocation: 'Study / Shelf 3', format: 'Hardcover', condition: 'Good', purchasePrice: 425, currency: 'USD', personalNotes: 'Signed copy', loanedTo: 'Alex', loanedAt: '2026-12-20' } });
    book = (await prisma.book.findUnique({ where: { id: book.id } }))!;
    expect(book).toMatchObject({ purchasePrice: 425, loanedTo: 'Alex', shelfLocation: 'Study / Shelf 3' }); expect(book.loanedAt?.toISOString().slice(0, 10)).toBe('2026-12-20');
    const backup = await exportBackup(owner); expect(backup.books[0]).toMatchObject({ personalNotes: 'Signed copy', format: 'Hardcover', currency: 'USD' });
    await restoreBackup(other, backup); expect(await prisma.book.findFirst({ where: { userId: other } })).toMatchObject({ shelfLocation: 'Study / Shelf 3', loanedTo: 'Alex', purchasePrice: 425 });
    const returned = await libraryAction(owner, { action: 'patch', books: [{ id: book.id, updatedAt: book.updatedAt.toISOString() }], changes: { loanedTo: null } });
    expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ loanedTo: null, loanedAt: null }); await undo(receipt(returned)); expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ loanedTo: 'Alex' });
  });
  it('bulk-updates only selected fields, preserves reading sessions, and undoes the whole batch atomically', async () => {
    const a = await copy(), b = await copy(owner, 'Another Book');
    const session = await prisma.readingSession.create({ data: { bookId: a.id, baselinePage: 10, totalPages: 200 } });
    const result = await libraryAction(owner, { action: 'patch', books: [a, b].map(book => ({ id: book.id, updatedAt: book.updatedAt.toISOString() })), changes: { readingStatus: 'READ', tags: ['favorite'], shelfLocation: 'Hall' } });
    expect(await prisma.book.count({ where: { userId: owner, readingStatus: 'READ', shelfLocation: 'Hall' } })).toBe(2);
    expect(await prisma.readingSession.findUnique({ where: { id: session.id } })).toMatchObject({ finishedAt: null, baselinePage: 10 });
    await undo(receipt(result)); expect(await prisma.book.count({ where: { userId: owner, readingStatus: 'UNREAD', shelfLocation: null } })).toBe(2);
    expect(await undo(receipt(result))).toEqual({ undone: true });
  });
  it('rejects foreign, duplicate and stale selections without partially modifying any book', async () => {
    const a = await copy(), foreign = await copy(other);
    await expect(libraryAction(owner, { action: 'patch', books: [a, foreign].map(book => ({ id: book.id, updatedAt: book.updatedAt.toISOString() })), changes: { readingStatus: 'READ' } })).rejects.toMatchObject({ status: 404 });
    await expect(libraryAction(owner, { action: 'patch', books: [{ id: a.id, updatedAt: new Date(0).toISOString() }], changes: { shelfLocation: 'Wrong' } })).rejects.toMatchObject({ status: 409 });
    await expect(libraryAction(owner, { action: 'patch', books: [a, a].map(book => ({ id: book.id, updatedAt: book.updatedAt.toISOString() })), changes: { readingStatus: 'READ' } })).rejects.toMatchObject({ status: 400 });
    expect(await prisma.book.findUnique({ where: { id: a.id } })).toMatchObject({ readingStatus: 'UNREAD', shelfLocation: null });
  });
  it('restores a removed copy with locked covers, omnibus links and complete reading history', async () => {
    const book = await copy(); const work = await prisma.work.create({ data: { userId: owner, title: 'Included Story', authorName: 'Test Writer' } });
    await prisma.bookContent.create({ data: { bookId: book.id, workId: work.id } });
    const session = await prisma.readingSession.create({ data: { bookId: book.id, baselinePage: 0, totalPages: 300 } });
    const log = await prisma.readingLog.create({ data: { sessionId: session.id, requestId: crypto.randomUUID(), page: 224, occurredAt: new Date(), note: 'Stopped here' } });
    const result = await libraryAction(owner, { action: 'remove', id: book.id, updatedAt: book.updatedAt.toISOString() }); expect(await prisma.book.findUnique({ where: { id: book.id } })).toBeNull();
    await undo(receipt(result)); expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ coverLocked: true }); expect(await prisma.readingLog.findUnique({ where: { id: log.id } })).toMatchObject({ page: 224, note: 'Stopped here' }); expect(await prisma.bookContent.count({ where: { bookId: book.id } })).toBe(1);
  });
  it('cleans up the last author and invalidates old undo tokens when restoring an empty library', async () => {
    const book = await copy(); const backup = await exportBackup(owner);
    const result = await libraryAction(owner, { action: 'remove', id: book.id, updatedAt: book.updatedAt.toISOString() });
    expect(await prisma.author.count({ where: { userId: owner } })).toBe(0);
    await restoreBackup(owner, backup); expect(await prisma.book.count({ where: { userId: owner } })).toBe(1);
    await expect(undo(receipt(result))).rejects.toMatchObject({ status: 404 });
  });
  it('refuses undo after a newer change, and rejects foreign and expired tokens', async () => {
    const book = await copy(); const result = await libraryAction(owner, { action: 'patch', books: [{ id: book.id, updatedAt: book.updatedAt.toISOString() }], changes: { readingStatus: 'READ' } }); const token = receipt(result);
    await expect(undo(token, other)).rejects.toMatchObject({ status: 404 });
    await prisma.book.update({ where: { id: book.id }, data: { title: 'A correction', updatedAt: new Date(Date.now() + 2000) } });
    await expect(undo(token)).rejects.toMatchObject({ status: 409 }); expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ readingStatus: 'READ', title: 'A correction' });
    await prisma.undoAction.update({ where: { id: token }, data: { expiresAt: new Date(0) } }); await expect(undo(token)).rejects.toThrow(/expired/);
  });
  it('undoes a wishlist purchase once, restores its note and version, and protects newly logged reading data', async () => {
    const input = wishlistInput.parse({ title: 'Wanted book', authorName: 'A Writer', note: 'Find at the thrift store' }); const saved = await saveWishlist(owner, input);
    const bought = await purchaseWishlist(owner, saved.item.id, saved.item.version, input, true); const token = receipt(bought);
    await undo(token); expect(await prisma.book.findUnique({ where: { id: bought.id } })).toBeNull(); expect(await prisma.wishlistItem.findUnique({ where: { id: saved.item.id } })).toMatchObject({ note: input.note, version: saved.item.version + 1 });
    await undo(token); expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
    const again = await purchaseWishlist(owner, saved.item.id, saved.item.version + 1, input, true); await prisma.readingSession.create({ data: { bookId: again.id, baselinePage: 0 } });
    await expect(undo(receipt(again))).rejects.toMatchObject({ status: 409 }); expect(await prisma.book.findUnique({ where: { id: again.id } })).not.toBeNull();
  });
  it('limits bulk requests and rejects invalid prices and unrecognized fields', () => {
    expect(actionSchema.safeParse({ action: 'patch', books: Array.from({ length: 201 }, () => ({ id: crypto.randomUUID(), updatedAt: new Date().toISOString() })), changes: { readingStatus: 'READ' } }).success).toBe(false);
    expect(actionSchema.safeParse({ action: 'patch', books: [{ id: crypto.randomUUID(), updatedAt: new Date().toISOString() }], changes: { purchasePrice: -1, userId: other } }).success).toBe(false);
  });
});
