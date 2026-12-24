import { recordUndo } from '@/lib/books/library-actions';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { retryTransaction } from '@/lib/transaction-retry';
import { wishlistIdentity, type WishlistInput } from './validation';

export class WishlistError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}
export async function listWishlist(userId: string) {
  return prisma.$transaction(async tx => {
    const [items, books] = await Promise.all([
      tx.wishlistItem.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      tx.book.findMany({ where: { userId }, select: { id: true, title: true, isbn13: true, author: { select: { name: true } } } }),
    ]);
    const byIsbn = new Map(books.flatMap(book => book.isbn13 ? [[book.isbn13, book.id] as const] : []));
    const byIdentity = new Map(books.map(book => [wishlistIdentity(book.title, book.author.name), book.id]));
    return items.map(item => ({ ...item, ownedBookId: (item.isbn13 ? byIsbn.get(item.isbn13) : null) ?? byIdentity.get(item.identity) ?? null }));
  }, { isolationLevel: 'RepeatableRead' });
}
export async function saveWishlist(userId: string, input: WishlistInput) {
  const identity = wishlistIdentity(input.title, input.authorName);
  return retryTransaction(() => prisma.$transaction(async tx => {
    const existing = await tx.wishlistItem.findFirst({ where: { userId, OR: [{ identity }, ...(input.isbn13 ? [{ isbn13: input.isbn13 }] : [])] } });
    // Repeated saves preserve existing notes and manually selected metadata.
    if (existing) return { item: existing, added: false };
    return { item: await tx.wishlistItem.create({ data: { ...input, identity, userId } }), added: true };
  }, { isolationLevel: 'Serializable' }));
}
export async function editWishlist(userId: string, id: string, version: number, input: WishlistInput) {
  return retryTransaction(() => prisma.$transaction(async tx => {
    const existing = await tx.wishlistItem.findFirst({ where: { userId, id } });
    if (!existing) throw new WishlistError('Wishlist item not found', 404);
    if (existing.version !== version) throw new WishlistError('This item changed elsewhere. Refresh before saving.');
    const identity = wishlistIdentity(input.title, input.authorName);
    const duplicate = await tx.wishlistItem.findFirst({ where: { userId, id: { not: id }, OR: [{ identity }, ...(input.isbn13 ? [{ isbn13: input.isbn13 }] : [])] } });
    if (duplicate) throw new WishlistError('That book is already on your wishlist.');
    return tx.wishlistItem.update({ where: { id, userId }, data: { ...input, identity, version: { increment: 1 } } });
  }, { isolationLevel: 'Serializable' }));
}
export async function removeWishlist(userId: string, id: string, version: number) {
  const result = await prisma.wishlistItem.deleteMany({ where: { userId, id, version } });
  if (!result.count) {
    const existing = await prisma.wishlistItem.findFirst({ where: { id, userId } });
    if (existing) throw new WishlistError('This item changed elsewhere. Refresh before removing.');
  }
}
export async function purchaseWishlist(userId: string, id: string, version: number, input: WishlistInput, allowUndo = false) {
  return retryTransaction(() => prisma.$transaction(tx => purchaseWishlistInTransaction(tx, userId, id, version, input, null, allowUndo), { isolationLevel: 'Serializable' }));
}
export async function purchaseWishlistInTransaction(tx: Prisma.TransactionClient, userId: string, id: string, version: number, input: WishlistInput, workId: string | null = null, allowUndo = false) {
    const importKey = `wishlist:${id}`;
    const previous = await tx.book.findUnique({ where: { userId_importKey: { userId, importKey } } });
    if (previous) return previous;
    const item = await tx.wishlistItem.findFirst({ where: { userId, id } });
    if (!item) throw new WishlistError('Wishlist item not found', 404);
    if (item.version !== version) throw new WishlistError('This item changed elsewhere. Refresh before adding your copy.');
    const books = await tx.book.findMany({ where: { userId }, include: { author: true } });
    if (books.some(book => (input.isbn13 && book.isbn13 === input.isbn13) || wishlistIdentity(book.title, book.author.name) === wishlistIdentity(input.title, input.authorName))) throw new WishlistError('A matching book is already in your library. Review it before adding another copy.');
    if (workId && !await tx.work.findFirst({ where: { id: workId, userId }, select: { id: true } })) throw new WishlistError('The linked work is no longer available. Refresh shopping mode.');
    const author = await tx.author.upsert({ where: { userId_name: { userId, name: input.authorName } }, update: {}, create: { userId, name: input.authorName } });
    const book = await tx.book.create({ data: { userId, workId, authorId: author.id, title: input.title, isbn13: input.isbn13, coverUrl: input.coverUrl, coverLocked: !!input.coverUrl, publicationYear: input.publicationYear, source: 'MANUAL', readingStatus: 'UNREAD', importKey } });
    await tx.wishlistItem.delete({ where: { id, userId } });
    const undo = allowUndo ? await recordUndo(tx, userId, 'purchase', { bookId: book.id, updatedAt: book.updatedAt.toISOString(), wishlist: item }) : undefined;
    return { ...book, ...(undo ? { undo } : {}) };
}
