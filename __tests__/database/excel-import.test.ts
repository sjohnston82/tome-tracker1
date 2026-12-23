// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { previewExcelImport, applyExcelImport } from '@/lib/import/excel/service';
import type { Draft } from '@/lib/import/excel/model';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Excel database tests require a disposable localhost database');
const draft = (): Draft => ({ fileName: 'Books.xlsx', hash: 'a'.repeat(64), sheet: 'Collection', rows: [{ row: 2, title: 'The New Book', authorName: 'Test Writer', isbn: '9780451187840', readingStatus: 'READ', publicationYear: '2000', publisher: 'A Publisher', seriesName: 'A Series', seriesNumber: '0.5', owned: 'Yes', skip: false, match: null, createSeparate: false }, { row: 3, title: 'An Omnibus', authorName: 'Other Writer', isbn: '', readingStatus: 'UNREAD', publicationYear: '', publisher: '', seriesName: '', seriesNumber: '', owned: '', skip: false, match: null, createSeparate: false }] });
let owner: string, other: string;
beforeAll(async () => { owner = (await prisma.user.create({ data: { email: `excel-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } })).id; other = (await prisma.user.create({ data: { email: `excel-other-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } })).id; });
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } }); await prisma.$disconnect(); });
describe('transactional Excel import', () => {
  it('stages without book writes, reconciles counts, and safely repeats confirmation and reuploads', async () => {
    const preview = await previewExcelImport(owner, draft()); expect(preview.summary.add).toBe(2); expect(await prisma.book.count({ where: { userId: owner } })).toBe(0);
    const first = await applyExcelImport(owner, preview.token); expect(first).toMatchObject({ applied: true, actualOwned: 2, actualStatuses: { READ: 1, UNREAD: 1 }, reconciled: true });
    expect(await applyExcelImport(owner, preview.token)).toEqual(first);
    const again = await previewExcelImport(owner, { ...draft(), fileName: 'Renamed.xlsx', hash: 'b'.repeat(64), rows: [...draft().rows].reverse() }); expect(again.summary).toMatchObject({ add: 0, reuse: 2 }); await applyExcelImport(owner, again.token); expect(await prisma.book.count({ where: { userId: owner } })).toBe(2);
  });
  it('preserves manual metadata, locked covers, reading status and reading sessions after renaming', async () => {
    const book = await prisma.book.findFirstOrThrow({ where: { userId: owner, isbn13: '9780451187840' } });
    await prisma.book.update({ where: { id: book.id }, data: { title: 'Manual Title', isbn13: null, readingStatus: 'READING', publicationYear: 1995, coverLocked: true, coverUrl: 'https://covers.openlibrary.org/b/id/123-M.jpg' } });
    await prisma.readingSession.create({ data: { bookId: book.id, totalPages: 600 } });
    const preview = await previewExcelImport(owner, draft()); expect(preview.summary).toMatchObject({ reuse: 2, add: 0 }); const result = await applyExcelImport(owner, preview.token); expect(result.reconciled).toBe(false);
    expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ title: 'Manual Title', isbn13: null, readingStatus: 'READING', publicationYear: 1995, coverLocked: true }); expect(await prisma.readingSession.count({ where: { bookId: book.id } })).toBe(1);
  });
  it('rejects another account token and stale or replaced previews without partial additions', async () => {
    const preview = await previewExcelImport(owner, draft()); await expect(applyExcelImport(other, preview.token)).rejects.toThrow('Preview');
    const book = await prisma.book.findFirstOrThrow({ where: { userId: owner } }); await prisma.book.update({ where: { id: book.id }, data: { title: 'Changed after preview' } });
    await expect(applyExcelImport(owner, preview.token)).rejects.toThrow('changed after preview');
    const replacement = await previewExcelImport(owner, draft()); await expect(applyExcelImport(owner, preview.token)).rejects.toThrow('no longer current'); expect(replacement.ready).toBe(true);
    expect(await prisma.book.count({ where: { userId: other } })).toBe(0);
  });
  it('skips unowned rows, collapses duplicate books, and serializes concurrent confirmation', async () => {
    const input = draft(); input.rows.push({ ...input.rows[0], row: 4 }, { ...input.rows[0], row: 5, title: 'Missing Series Entry', owned: 'No' });
    const preview = await previewExcelImport(other, input); expect(preview.summary).toMatchObject({ add: 2, skipped: 1, duplicates: 1 });
    const results = await Promise.all([applyExcelImport(other, preview.token), applyExcelImport(other, preview.token)]); expect(results.every(result => result.applied)).toBe(true); expect(await prisma.book.count({ where: { userId: other } })).toBe(2); expect(await prisma.work.count({ where: { userId: other } })).toBe(0);
  });
  it('reconciles a 259-book worksheet and reruns without duplicates', async () => {
    const user = await prisma.user.create({ data: { email: `excel-large-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } });
    try {
      const input = draft(); input.rows = Array.from({ length: 259 }, (_, index) => ({ ...input.rows[0], row: index + 2, title: `Synthetic collection book ${index}`, isbn: '', readingStatus: index < 155 ? 'READ' : index === 155 ? 'READING' : 'UNREAD' }));
      const preview = await previewExcelImport(user.id, input); expect(preview.summary.add).toBe(259);
      expect(await applyExcelImport(user.id, preview.token)).toMatchObject({ actualOwned: 259, actualStatuses: { READ: 155, UNREAD: 103, READING: 1, UNKNOWN: 0 }, reconciled: true });
      const again = await previewExcelImport(user.id, input); expect(again.summary).toMatchObject({ add: 0, reuse: 259 }); await applyExcelImport(user.id, again.token); expect(await prisma.book.count({ where: { userId: user.id } })).toBe(259);
    } finally { await prisma.user.delete({ where: { id: user.id } }); }
  }, 60000);

  it('rejects unresolved and expired previews without partial book additions', async () => {
    const before = await prisma.book.count({ where: { userId: other } });
    const invalid = draft(); invalid.rows[0].readingStatus = 'Maybe'; const blocked = await previewExcelImport(other, invalid); expect(blocked.ready).toBe(false); await expect(applyExcelImport(other, blocked.token)).rejects.toThrow('Resolve or skip');
    const preview = await previewExcelImport(other, draft());
    await prisma.collectionImport.update({ where: { userId_dataset: { userId: other, dataset: 'excel-import:preview' } }, data: { updatedAt: new Date(Date.now() - 25 * 3600_000) } });
    await expect(applyExcelImport(other, preview.token)).rejects.toThrow('expired'); expect(await prisma.book.count({ where: { userId: other } })).toBe(before);
  });

});
