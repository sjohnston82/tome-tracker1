// @vitest-environment node
import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { getShoppingSnapshot, purchaseShopping } from '@/lib/shopping/service';
import { saveWishlist, editWishlist, purchaseWishlist } from '@/lib/wishlist/service';
import { listSeries } from '@/lib/series/service';
import { setSeriesVisibility } from '@/lib/series/visibility-service';
import { wishlistInput } from '@/lib/wishlist/validation';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Shopping tests require a disposable local database');
const users: string[] = [];
let owner: string, other: string, author: string, missing: string, owned: string;
const input = () => wishlistInput.parse({ title: 'The Missing Novel', authorName: 'A Writer', publicationYear: 2001 });
const target = async (kind: 'work' | 'wishlist' = 'work') => {
  const list = await getShoppingSnapshot(owner); const item = list.items.find(item => kind === 'wishlist' ? !!item.wishlist : !!item.workId)!;
  return { kind, id: item.id.split(':')[1], version: item.version };
};
beforeEach(async () => {
  owner = (await prisma.user.create({ data: { email: `shop-${crypto.randomUUID()}@example.test`, passwordHash: 'not-for-login' } })).id;
  other = (await prisma.user.create({ data: { email: `shop-other-${crypto.randomUUID()}@example.test`, passwordHash: 'not-for-login' } })).id; users.push(owner, other);
  author = (await prisma.author.create({ data: { userId: owner, name: 'A Writer' } })).id;
  const first = await prisma.work.create({ data: { userId: owner, title: 'Owned Novel', authorName: 'A Writer' } });
  missing = (await prisma.work.create({ data: { userId: owner, title: input().title, authorName: 'A Writer', publicationYear: 2001 } })).id;
  owned = (await prisma.book.create({ data: { userId: owner, authorId: author, workId: first.id, title: first.title, readingStatus: 'READ', coverUrl: 'https://covers.openlibrary.org/b/id/1-M.jpg', coverLocked: true, source: 'MANUAL' } })).id;
  const series = await prisma.series.create({ data: { userId: owner, name: 'A Series' } });
  await prisma.seriesEntry.createMany({ data: [{ seriesId: series.id, workId: first.id, position: 1, isConfirmed: true }, { seriesId: series.id, workId: missing, position: 2, isConfirmed: true }] });
});
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect(); });
describe('shopping persistence and duplicate prevention', () => {
  it('combines the wishlist and missing works without writing library metadata', async () => {
    await saveWishlist(owner, { ...input(), note: 'A recommendation' });
    const before = await prisma.book.findUnique({ where: { id: owned } });
    const list = await getShoppingSnapshot(owner);
    expect(list.items).toHaveLength(1); expect(list.items[0]).toMatchObject({ workId: missing, note: 'A recommendation', wishlist: { version: 0 } });
    expect(await prisma.book.findUnique({ where: { id: owned } })).toEqual(before); expect((await getShoppingSnapshot(other)).items).toEqual([]);
  });
  it('recognizes owned works inside an omnibus in both shopping and ownership search data', async () => {
    const content = await prisma.work.create({ data: { userId: owner, title: 'An Included Novella', authorName: 'A Writer' } });
    await prisma.bookContent.create({ data: { bookId: owned, workId: content.id } });
    const series = await prisma.series.findFirstOrThrow({ where: { userId: owner } });
    await prisma.seriesEntry.create({ data: { seriesId: series.id, workId: content.id, position: 1.5 } });
    await saveWishlist(owner, { ...input(), title: content.title });
    const result = await getShoppingSnapshot(owner);
    expect(result.items.find(item => item.title === content.title)?.ownedBookId).toBe(owned);
    expect(result.books.find(book => book.id === owned)?.includedTitles).toContain(content.title);
    expect(result.items.filter(item => !item.ownedBookId).map(item => item.title)).toEqual(['The Missing Novel']);
  });
  it('uses ownership instead of retired shelf preferences without reviving abandoned catalog series', async () => {
    const initial = (await listSeries(owner))[0];
    await setSeriesVisibility(owner, initial.id, { mode: 'hidden', version: initial.visibilityVersion! });
    expect((await getShoppingSnapshot(owner)).items.map(item => item.workId)).toEqual([missing]);
    await saveWishlist(owner, input());
    const explicit = await getShoppingSnapshot(owner);
    expect(explicit.items).toHaveLength(1); expect(explicit.items[0].series.map(series => series.id)).toEqual([initial.id]);
    const extra = await prisma.work.create({ data: { userId: owner, title: 'Another Story', authorName: 'A Writer' } });
    const shelf = await prisma.series.create({ data: { userId: owner, name: 'A Future Shelf' } });
    await prisma.seriesEntry.create({ data: { seriesId: shelf.id, workId: extra.id } });
    expect((await getShoppingSnapshot(owner)).items.some(item => item.workId === extra.id)).toBe(false);
    const current = (await listSeries(owner)).find(item => item.id === shelf.id)!;
    await setSeriesVisibility(owner, shelf.id, { mode: 'following', version: current.visibilityVersion! });
    expect((await getShoppingSnapshot(owner)).items.some(item => item.workId === extra.id)).toBe(false);
  });
  it('links a reviewed missing-series purchase to the actual work and leaves existing records untouched', async () => {
    const before = await prisma.book.findUnique({ where: { id: owned } }); const selected = await target();
    const copy = await purchaseShopping(owner, selected, { ...input(), title: 'My paperback edition' });
    expect(copy).toMatchObject({ workId: missing, title: 'My paperback edition', readingStatus: 'UNREAD', userId: owner });
    expect((await getShoppingSnapshot(owner)).items).toEqual([]);
    expect(await prisma.book.findUnique({ where: { id: owned } })).toEqual(before); expect((await prisma.work.findUniqueOrThrow({ where: { id: missing } })).title).toBe('The Missing Novel');
  });
  it('removes a confirmed wishlist purchase and preserves its series link across API replays', async () => {
    const saved = await saveWishlist(owner, input()); const selected = await target('wishlist');
    const first = await purchaseShopping(owner, selected, input());
    const replay = await purchaseWishlist(owner, saved.item.id, 0, input());
    expect(first.workId).toBe(missing); expect(replay.id).toBe(first.id); expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(0); expect(await prisma.book.count({ where: { userId: owner } })).toBe(2);
  });
  it('makes repeated and concurrent confirmations idempotent', async () => {
    const selected = await target(); const copies = await Promise.all([purchaseShopping(owner, selected, input()), purchaseShopping(owner, selected, input())]);
    expect(copies[0].id).toBe(copies[1].id); expect((await purchaseShopping(owner, selected, { ...input(), title: 'Do not overwrite' })).title).toBe(input().title);
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(2);
  });
  it('rejects stale wishlist and work reviews without consuming wishlist data', async () => {
    const saved = await saveWishlist(owner, input()); const selected = await target('wishlist');
    await editWishlist(owner, saved.item.id, 0, { ...input(), note: 'Manually updated' });
    await expect(purchaseShopping(owner, selected, input())).rejects.toThrow(/changed/); expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
    await prisma.wishlistItem.deleteMany({ where: { userId: owner } }); const workTarget = await target(); await prisma.work.update({ where: { id: missing }, data: { title: 'Corrected metadata' } });
    await expect(purchaseShopping(owner, workTarget, input())).rejects.toThrow(/changed/); expect(await prisma.book.count({ where: { userId: owner } })).toBe(1);
  });
  it('rejects another user’s target and a source which became owned after review', async () => {
    const selected = await target(); await expect(purchaseShopping(other, selected, input())).rejects.toThrow(/no longer/);
    await prisma.book.create({ data: { userId: owner, authorId: author, workId: missing, title: input().title, source: 'MANUAL', readingStatus: 'READING' } });
    await expect(purchaseShopping(owner, selected, input())).rejects.toThrow(/no longer/); expect(await prisma.book.count({ where: { userId: other } })).toBe(0); expect(await prisma.book.count({ where: { userId: owner } })).toBe(2);
  });
  it('does not sell a duplicate ISBN as a different missing title', async () => {
    await prisma.book.update({ where: { id: owned }, data: { isbn13: '9780553579901' } });
    await expect(purchaseShopping(owner, await target(), { ...input(), isbn13: '9780553579901' })).rejects.toThrow(/already/); expect(await prisma.book.count({ where: { userId: owner } })).toBe(1);
  });
});
