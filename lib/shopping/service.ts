import { recordUndo } from '@/lib/books/library-actions';
import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { retryTransaction } from '@/lib/transaction-retry';
import { listSeries } from '@/lib/series/service';
import { ownedEditions } from '@/lib/series/checklist';
import { ownershipIdentity } from '@/lib/series/catalog-view';
import { purchaseWishlistInTransaction, WishlistError } from '@/lib/wishlist/service';
import type { WishlistInput } from '@/lib/wishlist/validation';
import { buildShoppingItems, type ShoppingSnapshot } from './model';

async function snapshot(tx: Prisma.TransactionClient, userId: string): Promise<ShoppingSnapshot> {
  const [catalog, wishlist, copies] = await Promise.all([
    listSeries(userId, tx),
    tx.wishlistItem.findMany({ where: { userId }, select: { id: true, version: true, title: true, authorName: true, isbn13: true, coverUrl: true, publicationYear: true, note: true } }),
    tx.book.findMany({ where: { userId }, select: { id: true, title: true, isbn13: true, isbn10: true, coverUrl: true, readingStatus: true, author: { select: { name: true } } } }),
  ]);
  const books = copies.map(({ author, ...book }) => ({ ...book, authorName: author.name, includedTitles: [...new Set(catalog.flatMap(shelf => shelf.entries.filter(entry => ownedEditions(entry).some(copy => copy.id === book.id)).map(entry => entry.work.title).filter(title => title !== book.title)))] }));
  const items = buildShoppingItems(wishlist, catalog, books).map(item => ({ ...item, version: createHash('sha256').update(JSON.stringify([item.id, item.title, item.authorName, item.publicationYear, item.wishlist?.version, item.workId, item.series, item.ownedBookId, item.needsReview])).digest('hex') }));
  return { userId, syncedAt: new Date().toISOString(), items, books };
}
export function getShoppingSnapshot(userId: string) {
  return prisma.$transaction(tx => snapshot(tx, userId), { isolationLevel: 'RepeatableRead', maxWait: 10000, timeout: 15000 });
}
export async function purchaseShopping(userId: string, target: { kind: 'work' | 'wishlist'; id: string; version: string }, input: WishlistInput, allowUndo = false) {
  return retryTransaction(() => prisma.$transaction(async tx => {
    const importKey = target.kind === 'wishlist' ? `wishlist:${target.id}` : `shopping-work:${target.id}`;
    const previous = await tx.book.findUnique({ where: { userId_importKey: { userId, importKey } } });
    if (previous) return previous;
    const current = await snapshot(tx, userId);
    const item = current.items.find(row => row.id === `${target.kind}:${target.id}`);
    if (!item) throw new WishlistError('This book is no longer on the shopping list. Refresh before adding your copy.');
    if (item.version !== target.version || item.ownedBookId) throw new WishlistError('The shopping list changed or you already own this book. Refresh and check your shelves.');
    if (item.wishlist) return purchaseWishlistInTransaction(tx, userId, item.wishlist.id, item.wishlist.version, input, item.workId, allowUndo);
    if (!item.workId || !await tx.work.findFirst({ where: { id: item.workId, userId }, select: { id: true } })) throw new WishlistError('Work not found', 404);
    if (current.books.some(book => (input.isbn13 && book.isbn13 === input.isbn13) || ownershipIdentity(book.title, book.authorName) === ownershipIdentity(input.title, input.authorName))) throw new WishlistError('A matching copy is already on your shelves. Review it before adding another.');
    const author = await tx.author.upsert({ where: { userId_name: { userId, name: input.authorName } }, update: {}, create: { userId, name: input.authorName } });
    const book = await tx.book.create({ data: { userId, authorId: author.id, workId: item.workId, title: input.title, isbn13: input.isbn13, publicationYear: input.publicationYear, coverUrl: input.coverUrl, coverLocked: !!input.coverUrl, source: 'MANUAL', readingStatus: 'UNREAD', importKey } });
    const undo = allowUndo ? await recordUndo(tx, userId, 'purchase', { bookId: book.id, updatedAt: book.updatedAt.toISOString(), wishlist: null }) : undefined;
    return { ...book, ...(undo ? { undo } : {}) };
  }, { isolationLevel: 'Serializable', maxWait: 10000, timeout: 15000 }));
}
