import { ownedEditions, type ChecklistSeries } from '@/lib/series/checklist';
import { isSeriesVisible } from '@/lib/series/shelf-preference';
import { ownershipIdentity } from '@/lib/series/catalog-view';
import { authorSortKey } from '@/lib/books/author-sort';
import { normalizeToIsbn13 } from '@/lib/books/isbn';
import type { WishlistInput } from '@/lib/wishlist/validation';

export type ShoppingBook = { id: string; title: string; authorName: string; isbn13: string | null; isbn10: string | null; coverUrl: string | null; readingStatus: string; includedTitles: string[] };
export type Membership = { id: string; name: string; position: string | number | null; confirmed: boolean };
export type ShoppingItem = WishlistInput & { id: string; version: string; workId: string | null; wishlist: { id: string; version: number } | null; series: Membership[]; needsReview: boolean; ownedBookId: string | null };
export type ShoppingSnapshot = { userId: string; syncedAt: string; items: ShoppingItem[]; books: ShoppingBook[] };
export type SavedShopping = { snapshot: ShoppingSnapshot; savedAt: string };
type Wish = WishlistInput & { id: string; version: number };

export function buildShoppingItems(wishes: Wish[], series: ChecklistSeries[], books: ShoppingBook[]): ShoppingItem[] {
  const owned = new Map(books.map(book => [ownershipIdentity(book.title, book.authorName), book.id]));
  const works = new Map<string, ShoppingItem>();
  for (const shelf of series) for (const entry of shelf.entries) {
    const key = ownershipIdentity(entry.work.title, entry.work.authorName);
    const editions = ownedEditions(entry);
    if (editions.length) owned.set(key, editions[0].id);
    if (!isSeriesVisible(shelf, { showHidden: false, showUnowned: false, selected: null }) || editions.length) continue;
    const group = entry.keepSeparate ? `separate:${entry.work.id}` : key;
    let item = works.get(group);
    if (!item) {
      item = { id: `work:${entry.work.id}`, version: '', workId: entry.work.id, wishlist: null, title: entry.work.title, authorName: entry.work.authorName, publicationYear: entry.work.publicationYear, isbn13: null, coverUrl: null, note: '', series: [], needsReview: !!entry.keepSeparate, ownedBookId: null };
      works.set(group, item);
    }
    if (!item.series.some(link => link.id === shelf.id)) item.series.push({ id: shelf.id, name: shelf.name, position: entry.position, confirmed: entry.isConfirmed });
  }
  for (const item of works.values()) if (owned.has(ownershipIdentity(item.title, item.authorName))) item.needsReview = true;
  const merged = new Set<ShoppingItem>();
  const result: ShoppingItem[] = wishes.map(wish => {
    const identity = ownershipIdentity(wish.title, wish.authorName);
    const matches = [...works.values()].filter(item => ownershipIdentity(item.title, item.authorName) === identity);
    const candidate = matches.length === 1 ? matches[0] : null;
    const ownedBookId = (wish.isbn13 ? books.find(book => book.isbn13 === wish.isbn13)?.id : null) ?? owned.get(identity) ?? null;
    // A user's rejected series match takes precedence over an inferred title match.
    const work = ownedBookId ? null : candidate;
    if (work) merged.add(work);
    return { ...wish, needsReview: matches.length > 1 || !!candidate?.needsReview, id: `wishlist:${wish.id}`, version: '', wishlist: { id: wish.id, version: wish.version }, workId: work?.workId ?? null, series: work?.series ?? [], ownedBookId };
  });
  result.push(...[...works.values()].filter(item => !merged.has(item)));
  return result.sort((a, b) => authorSortKey(a.authorName).localeCompare(authorSortKey(b.authorName)) || a.title.localeCompare(b.title));
}

export function searchShoppingBooks(books: ShoppingBook[], query: string) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [];
  const isbn = normalizeToIsbn13(query.replace(/[\s-]/g, ''));
  return books.filter(book => (isbn && [book.isbn13, book.isbn10 && normalizeToIsbn13(book.isbn10)].includes(isbn)) || [book.title, book.authorName, ...book.includedTitles, book.isbn13 ?? '', book.isbn10 ?? ''].some(value => value.toLocaleLowerCase().includes(term)));
}
