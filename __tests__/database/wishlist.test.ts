// @vitest-environment node
import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { editWishlist, listWishlist, purchaseWishlist, removeWishlist, saveWishlist } from '@/lib/wishlist/service';
import { wishlistInput } from '@/lib/wishlist/validation';
import { exportBackup, restoreBackup } from '@/lib/backup/service';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Wishlist tests require an explicitly enabled disposable localhost database');
const users: string[] = []; let owner: string, other: string;
const input = () => wishlistInput.parse({ title: 'The Left Hand of Darkness', authorName: 'Ursula K. Le Guin', isbn13: '9780441478125', coverUrl: 'https://covers.openlibrary.org/b/id/123-M.jpg', publicationYear: 1969, note: 'Recommended on YouTube; look for a paperback' });
beforeEach(async () => {
  owner = (await prisma.user.create({ data: { email: `wish-${crypto.randomUUID()}@example.test`, passwordHash: 'credentials' } })).id;
  other = (await prisma.user.create({ data: { email: `wish-other-${crypto.randomUUID()}@example.test`, passwordHash: 'other-credentials' } })).id;
  users.push(owner, other);
});
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect(); });
describe('wishlist persistence, account isolation, and purchasing', () => {
  it('saves unowned intentions without changing library counts or reading data', async () => {
    const result = await saveWishlist(owner, input());
    expect(result.added).toBe(true);
    expect(await listWishlist(other)).toEqual([]);
    expect((await listWishlist(owner))[0]).toMatchObject({ title: input().title, note: input().note, ownedBookId: null });
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0);
    expect(await prisma.author.count({ where: { userId: owner } })).toBe(0);
    expect(await prisma.readingSession.count({ where: { book: { userId: owner } } })).toBe(0);
  });
  it('deduplicates repeated and concurrent saves without overwriting corrected notes or covers', async () => {
    const results = await Promise.all([saveWishlist(owner, input()), saveWishlist(owner, input())]);
    expect(results.filter(r => r.added)).toHaveLength(1);
    const item = results[0].item;
    await editWishlist(owner, item.id, 0, { ...input(), note: 'My corrected note', coverUrl: null });
    const again = await saveWishlist(owner, { ...input(), title: 'THE LEFT HAND OF DARKNESS' });
    expect(again.added).toBe(false); expect(again.item.note).toBe('My corrected note'); expect(again.item.coverUrl).toBeNull();
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
  });
  it('also deduplicates by ISBN when provider titles differ', async () => {
    await saveWishlist(owner, input());
    expect((await saveWishlist(owner, { ...input(), title: 'A catalog subtitle edition' })).added).toBe(false);
  });
  it('rejects cross-account edits and purchases and does not delete another account’s item', async () => {
    const { item } = await saveWishlist(owner, input());
    await expect(editWishlist(other, item.id, 0, input())).rejects.toThrow('not found');
    await expect(purchaseWishlist(other, item.id, 0, input())).rejects.toThrow('not found');
    await removeWishlist(other, item.id, 0);
    expect(await prisma.wishlistItem.count({ where: { id: item.id } })).toBe(1);
  });
  it('rejects stale edits, purchases, and removal without losing newer corrections', async () => {
    const { item } = await saveWishlist(owner, input());
    await editWishlist(owner, item.id, 0, { ...input(), note: 'New note' });
    await expect(editWishlist(owner, item.id, 0, input())).rejects.toThrow('changed elsewhere');
    await expect(purchaseWishlist(owner, item.id, 0, input())).rejects.toThrow('changed elsewhere');
    await expect(removeWishlist(owner, item.id, 0)).rejects.toThrow('changed elsewhere');
    expect((await listWishlist(owner))[0].note).toBe('New note');
  });
  it('atomically adds the reviewed edition once, even with concurrent retries', async () => {
    const { item } = await saveWishlist(owner, input());
    const actual = { ...input(), isbn13: null, coverUrl: null, title: 'My actual copy' };
    const results = await Promise.all([purchaseWishlist(owner, item.id, 0, actual), purchaseWishlist(owner, item.id, 0, actual)]);
    expect(results[0].id).toBe(results[1].id);
    expect(results[0]).toMatchObject({ title: 'My actual copy', isbn13: null, coverUrl: null, readingStatus: 'UNREAD', userId: owner });
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(1);
    expect(await listWishlist(owner)).toEqual([]);
    expect((await purchaseWishlist(owner, item.id, 0, actual)).id).toBe(results[0].id);
  });
  it('shows existing ownership and refuses a duplicate purchase without changing metadata', async () => {
    const author = await prisma.author.create({ data: { userId: owner, name: input().authorName } });
    const book = await prisma.book.create({ data: { userId: owner, authorId: author.id, title: input().title, isbn13: input().isbn13, readingStatus: 'READ', source: 'MANUAL', coverLocked: true, publicationYear: 1970 } });
    const { item } = await saveWishlist(owner, input());
    expect((await listWishlist(owner))[0].ownedBookId).toBe(book.id);
    await expect(purchaseWishlist(owner, item.id, 0, input())).rejects.toThrow('already in your library');
    expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ readingStatus: 'READ', coverLocked: true, publicationYear: 1970 });
    expect(await listWishlist(owner)).toHaveLength(1);
  });
  it('removal affects only the wishlist and can be repeated safely', async () => {
    const { item } = await saveWishlist(owner, input());
    await removeWishlist(owner, item.id, 0); await removeWishlist(owner, item.id, 0);
    expect(await listWishlist(owner)).toEqual([]);
  });
  it('round-trips wishlist metadata in backups with new IDs and refuses restore over a nonempty wishlist', async () => {
    const { item } = await saveWishlist(owner, input());
    const snapshot = await exportBackup(owner);
    expect(snapshot.wishlist[0]).not.toHaveProperty('userId');
    await restoreBackup(other, snapshot);
    expect((await listWishlist(other))[0]).toMatchObject({ title: item.title, note: item.note, coverUrl: item.coverUrl });
    expect((await listWishlist(other))[0].id).not.toBe(item.id);
    await expect(restoreBackup(other, snapshot)).rejects.toThrow('empty library');
  });
  it('rolls back a conflicting edit rather than merging two distinct wishlist entries', async () => {
    await saveWishlist(owner, input());
    const { item } = await saveWishlist(owner, { ...input(), title: 'Another work', isbn13: null });
    await expect(editWishlist(owner, item.id, 0, input())).rejects.toThrow('already on your wishlist');
    expect(await listWishlist(owner)).toHaveLength(2);
  });
});
