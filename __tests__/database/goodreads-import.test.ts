// @vitest-environment node
import { beforeEach, afterEach, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { parseGoodreads } from '@/lib/import/goodreads/model';
import { previewGoodreads, applyGoodreads } from '@/lib/import/goodreads/service';
import { goodreadsCSV } from '../fixtures/goodreads';
import { readFileSync } from 'node:fs';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Goodreads tests require an explicitly enabled disposable local database.');
let owner: string, other: string;
const draft = () => parseGoodreads(goodreadsCSV(), 'goodreads.csv');
beforeEach(async () => {
  owner = (await prisma.user.create({ data: { email: `goodreads-${crypto.randomUUID()}@example.test`, passwordHash: 'test-only' } })).id;
  other = (await prisma.user.create({ data: { email: `goodreads-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test-only' } })).id;
});
afterEach(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } }); });
afterAll(() => prisma.$disconnect());
describe('Goodreads transactional imports', () => {
  it('imports the downloadable mock export and reruns it without extra books or wishlist entries', async () => {
    const input = await parseGoodreads(readFileSync('examples/goodreads/mock-goodreads.csv', 'utf8'), 'mock-goodreads.csv');
    const report = await previewGoodreads(owner, input);
    expect(report.summary).toMatchObject({ library: 5, wishlist: 1, duplicates: 2, skipped: 1, review: 0 });
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0);
    const applied = await applyGoodreads(owner, report.token);
    expect(applied.actualStatuses).toEqual({ PAUSED: 0, DNF: 1, READ: 2, UNREAD: 1, READING: 1, UNKNOWN: 0 });
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(5);
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
    expect(await prisma.readingSession.count({ where: { book: { userId: owner } } })).toBe(2);
    expect(await prisma.readingLog.count({ where: { session: { book: { userId: owner } } } })).toBe(0);
    const rerun = await previewGoodreads(owner, input);
    expect(rerun.summary).toMatchObject({ library: 0, wishlist: 0, review: 0 });
    await applyGoodreads(owner, rerun.token);
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(5);
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
  });
  it('previews without library changes, imports explicit ownership and wishlists, and makes concurrent confirmation idempotent', async () => {
    const report = await previewGoodreads(owner, await draft());
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0); expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(0);
    const [a, b] = await Promise.all([applyGoodreads(owner, report.token), applyGoodreads(owner, report.token)]);
    expect(a).toEqual(b); expect(a.actualStatuses).toEqual({ PAUSED: 0, DNF: 1, READ: 1, UNREAD: 0, READING: 1, UNKNOWN: 0 });
    const books = await prisma.book.findMany({ where: { userId: owner }, include: { readingSessions: true } });
    expect(books).toHaveLength(3); expect(books.flatMap(book => book.readingSessions)).toHaveLength(1);
    expect(books.flatMap(book => book.readingSessions)[0]).toMatchObject({ finishedAt: null, finishedOn: '2024-02-01', source: 'goodreads' });
    expect(books.find(book => book.title === 'First Book')).toMatchObject({ isbn13: '9780553579901', publicationYear: 1952, seriesName: 'A Series', seriesNumber: 0, readingStatus: 'READ' });
    expect(await prisma.wishlistItem.count({ where: { userId: owner, title: 'Wanted Book' } })).toBe(1);
    expect(books.some(book => ['Borrowed Book', 'Wanted Book'].includes(book.title))).toBe(false);
  });
  it('reruns safely after manual corrections without replacing titles, statuses, covers or wishlist notes', async () => {
    await applyGoodreads(owner, (await previewGoodreads(owner, await draft())).token);
    const book = await prisma.book.findFirstOrThrow({ where: { userId: owner, title: 'First Book' } });
    await prisma.book.update({ where: { id: book.id }, data: { title: 'My Corrected Title', publicationYear: 2005, readingStatus: 'READING', coverLocked: true, coverUrl: 'https://covers.openlibrary.org/b/id/42-M.jpg' } });
    const wish = await prisma.wishlistItem.findFirstOrThrow({ where: { userId: owner } });
    await prisma.wishlistItem.update({ where: { id: wish.id }, data: { note: 'Find a paperback', coverUrl: 'https://covers.openlibrary.org/b/id/43-M.jpg' } });
    const before = await prisma.book.findUniqueOrThrow({ where: { id: book.id } }), beforeWish = await prisma.wishlistItem.findUniqueOrThrow({ where: { id: wish.id } });
    const rerun = await previewGoodreads(owner, await parseGoodreads(goodreadsCSV(), 'a-new-export.csv'));
    expect(rerun.summary).toMatchObject({ library: 0, wishlist: 0, reused: 4 });
    await applyGoodreads(owner, rerun.token);
    expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toEqual(before);
    expect(await prisma.wishlistItem.findUniqueOrThrow({ where: { id: wish.id } })).toEqual(beforeWish);
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(3);
  });
  it('blocks a stale preview when the wishlist changes without partially importing physical books', async () => {
    const report = await previewGoodreads(owner, await draft());
    await prisma.wishlistItem.create({ data: { userId: owner, title: 'Another book', authorName: 'Another author', identity: 'new-wish' } });
    await expect(applyGoodreads(owner, report.token)).rejects.toThrow('changed after preview');
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0);
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
  });
  it('rejects another account’s token and foreign edition matches without leaking or changing its data', async () => {
    const report = await previewGoodreads(owner, await draft());
    await expect(applyGoodreads(other, report.token)).rejects.toThrow('no longer current');
    const author = await prisma.author.create({ data: { userId: other, name: 'A Writer' } });
    const book = await prisma.book.create({ data: { userId: other, authorId: author.id, title: 'First Book', source: 'MANUAL' } });
    const input = await draft(); input.rows[0].match = book.id;
    const rejected = await previewGoodreads(owner, input);
    expect(rejected.ready).toBe(false); expect(rejected.rows[0].candidates).toEqual([]);
    await expect(applyGoodreads(owner, rejected.token)).rejects.toThrow('Correct or skip');
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0);
    expect(await prisma.book.count({ where: { userId: other } })).toBe(1);
  });
  it('blocks the whole import if a wishlist row needs correction', async () => {
    const input = await draft(); input.rows[1].isbn = 'broken-isbn';
    const report = await previewGoodreads(owner, input); expect(report.ready).toBe(false);
    await expect(applyGoodreads(owner, report.token)).rejects.toThrow('Correct or skip');
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0); expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(0);
  });
  it('imports a wishlist-only selection without creating books, authors or reading sessions', async () => {
    const input = await draft(); input.rows = [input.rows[1]];
    await applyGoodreads(owner, (await previewGoodreads(owner, input)).token);
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0); expect(await prisma.author.count({ where: { userId: owner } })).toBe(0);
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
  });
});
