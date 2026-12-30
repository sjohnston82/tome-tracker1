import { AUDIBLE_CATALOG, remapAudibleCatalog } from '@/lib/import/audible/catalog';
import { readingOwner } from '@/lib/reading/parent';
import { isInventory, remapInventory } from '@/lib/library/inventory';
import { GOODREADS_IDS, remapGoodreadsIds } from '@/lib/import/goodreads/identity';
import { OWNED_FEEDBACK, remapOwnedFeedback } from '@/lib/recommendations/owned';
import { MANAGEMENT_DATASET, remapManagementState } from '@/lib/series/management-state';
import { UP_NEXT_DATASET, remapUpNext } from '@/lib/reading/up-next';
import { OWNERSHIP_DATASET, remapOwnershipReport } from '@/lib/series/ownership-decisions';
import { retryTransaction } from '@/lib/transaction-retry';
import { prisma } from '@/lib/db';
import { Prisma } from '@prisma/client';
import { backupSchema, type Backup } from './validation';
import { randomUUID } from 'node:crypto';

export async function exportBackup(userId: string, client?: Prisma.TransactionClient): Promise<Backup> {
  const read = async (tx: Prisma.TransactionClient): Promise<Backup> => {
    const [authors, works, books, series, entries, contents, sessions, logs, imports, wishlist, reflections, journal, loans, times, readingItems] = await Promise.all([
      tx.author.findMany({ where: { userId } }), tx.work.findMany({ where: { userId } }), tx.book.findMany({ where: { userId } }), tx.series.findMany({ where: { userId } }),
      tx.seriesEntry.findMany({ where: { series: { userId } } }), tx.bookContent.findMany({ where: { book: { userId } } }), tx.readingSession.findMany({ where: readingOwner(userId) }), tx.readingLog.findMany({ where: { session: readingOwner(userId) } }), tx.collectionImport.findMany({ where: { userId } }),
      tx.wishlistItem.findMany({ where: { userId } }), tx.readingReflection.findMany({ where: { userId } }), tx.journalEntry.findMany({ where: { userId } }), tx.loan.findMany({ where: { userId } }), tx.readingTime.findMany({ where: { session: readingOwner(userId) } }), tx.readingItem.findMany({ where: { userId } }),
    ]);
    // Parsing deliberately excludes account IDs, credentials and any unknown fields.
    return backupSchema.parse(JSON.parse(JSON.stringify({ format: 'tome-tracker-backup', version: 1, exportedAt: new Date().toISOString(), authors, works, books, series, entries, contents, sessions, logs, imports, wishlist, reflections, journal, loans, times, readingItems })));
  };
  return client ? read(client) : prisma.$transaction(read, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30000 });
}
export class NonemptyLibraryError extends Error {}
export async function restoreBackup(userId: string, input: unknown) {
  const backup = backupSchema.parse(input);
  await retryTransaction(() => prisma.$transaction(async tx => {
    const counts = await Promise.all([tx.book.count({ where: { userId } }), tx.author.count({ where: { userId } }), tx.work.count({ where: { userId } }), tx.series.count({ where: { userId } }), tx.collectionImport.count({ where: { userId } }), tx.wishlistItem.count({ where: { userId } })]);
    if (counts.some(Boolean)) throw new NonemptyLibraryError('Restore requires an empty library. Existing data will not be overwritten.');
    await tx.undoAction.deleteMany({ where: { userId } });
    const mapping = () => new Map<string, string>();
    const authors = mapping(), works = mapping(), books = mapping(), series = mapping(), sessions = mapping(), readingItems = mapping();
    for (const [items, map] of [[backup.authors, authors], [backup.works, works], [backup.books, books], [backup.series, series], [backup.sessions, sessions], [backup.readingItems, readingItems]] as const) for (const item of items) map.set(item.id, randomUUID());
    await tx.author.createMany({ data: backup.authors.map(a => ({ ...a, id: authors.get(a.id)!, userId })) });
    await tx.wishlistItem.createMany({ data: backup.wishlist.map(item => ({ ...item, id: randomUUID(), userId })) });
    await tx.work.createMany({ data: backup.works.map(w => ({ ...w, id: works.get(w.id)!, userId })) });
    await tx.series.createMany({ data: backup.series.map(s => ({ ...s, id: series.get(s.id)!, userId })) });
    await tx.book.createMany({ data: backup.books.map(b => ({ ...b, id: books.get(b.id)!, userId, authorId: authors.get(b.authorId)!, workId: b.workId ? works.get(b.workId)! : null })) });
    await tx.seriesEntry.createMany({ data: backup.entries.map(e => ({ ...e, id: randomUUID(), seriesId: series.get(e.seriesId)!, workId: works.get(e.workId)! })) });
    await tx.bookContent.createMany({ data: backup.contents.map(c => ({ bookId: books.get(c.bookId)!, workId: works.get(c.workId)! })) });
    await tx.readingItem.createMany({ data: backup.readingItems.map(item => ({ ...item, id: readingItems.get(item.id)!, userId, workId: works.get(item.workId)! })) });
    await tx.readingSession.createMany({ data: backup.sessions.map(s => ({ ...s, id: sessions.get(s.id)!, bookId: s.bookId ? books.get(s.bookId)! : null, readingItemId: s.readingItemId ? readingItems.get(s.readingItemId)! : null })) });
    await tx.readingTime.createMany({ data: backup.times.map(entry => ({ ...entry, id: randomUUID(), sessionId: sessions.get(entry.sessionId)! })) });
    await tx.readingLog.createMany({ data: backup.logs.map(l => ({ ...l, id: randomUUID(), sessionId: sessions.get(l.sessionId)! })) });
    await tx.loan.createMany({ data: backup.loans.map(loan => ({ ...loan, id: randomUUID(), userId, bookId: loan.bookId ? books.get(loan.bookId)! : null, bookKey: books.get(loan.bookKey) ?? loan.bookKey })) });
    await tx.journalEntry.createMany({ data: backup.journal.map(note => ({ ...note, id: randomUUID(), userId, bookId: note.bookId ? books.get(note.bookId)! : null, readingItemId: note.readingItemId ? readingItems.get(note.readingItemId)! : null, bookKey: books.get(note.bookKey) ?? readingItems.get(note.bookKey) ?? note.bookKey, sessionId: note.sessionId ? sessions.get(note.sessionId)! : null, sessionKey: note.sessionKey ? sessions.get(note.sessionKey) ?? note.sessionKey : null })) });
    await tx.readingReflection.createMany({ data: backup.reflections.map(r => ({ ...r, id: randomUUID(), userId, workId: works.get(r.workId)!, sessionId: r.sessionId ? sessions.get(r.sessionId)! : null, readKey: sessions.get(r.readKey) ?? r.readKey })) });
    await tx.collectionImport.createMany({ data: backup.imports.map(i => ({ ...i, id: randomUUID(), userId, manifest: i.manifest === null ? Prisma.JsonNull : i.manifest, report: i.dataset === AUDIBLE_CATALOG ? remapAudibleCatalog(i.report, readingItems) : isInventory(i.dataset) ? remapInventory(i.report, books) : i.dataset === GOODREADS_IDS ? remapGoodreadsIds(i.report, books) : i.dataset === OWNED_FEEDBACK ? remapOwnedFeedback(i.report, books) : i.dataset === UP_NEXT_DATASET ? remapUpNext(i.report, books) : i.dataset === MANAGEMENT_DATASET ? remapManagementState(i.report, series, works) : i.dataset === OWNERSHIP_DATASET ? remapOwnershipReport(i.report, works, books) : i.report === null ? Prisma.JsonNull : i.report })) });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60000 }));
  return { books: backup.books.length, logs: backup.logs.length };
}
const csvCell = (input: unknown) => { let value = String(input ?? ''); if (/^[\s]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value)) value = "'" + value; return '"' + value.replaceAll('"', '""') + '"'; };
export function libraryCSV(backup: Backup) {
  const authors = new Map(backup.authors.map(a => [a.id, a.name]));
  return '\ufeff' + [['Title', 'Author', 'ISBN13', 'ISBN10', 'Publication year', 'Reading status', 'Series', 'Series number', 'Publisher', 'Cover URL', 'Tags', 'Genres', 'Shelf location', 'Format', 'Condition', 'Purchase price', 'Currency', 'Personal notes', 'Borrower', 'Date lent', 'Return deadline'], ...backup.books.map(b => [b.title, authors.get(b.authorId), b.isbn13, b.isbn10, b.publicationYear, b.readingStatus, b.seriesName, b.seriesNumber, b.publisher, b.coverUrl, b.tags.join('; '), b.genres.join('; '), b.shelfLocation, b.format, b.condition, b.purchasePrice == null ? '' : (b.purchasePrice / 100).toFixed(2), b.currency, b.personalNotes, b.loanedTo, b.loanedAt?.slice(0, 10), b.loanDueOn])].map(row => row.map(csvCell).join(',')).join('\r\n');
}
