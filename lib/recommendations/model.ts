import { ownershipIdentity } from '@/lib/series/catalog-view';
import { authorPeople } from '@/lib/books/author-sort';
import type { WishlistInput } from '@/lib/wishlist/validation';
import type { ShoppingSnapshot } from '@/lib/shopping/model';
export type ReadingSeed = { title: string; authorName: string; readingStatus: string };
export type Recommendation = WishlistInput & { id: string; reason: string; source: 'catalog' | 'openlibrary'; sourceUrl: string | null };
export const authorIdentity = (name: string) => ownershipIdentity('', name);
export function recommendationAuthors(books: ReadingSeed[]) {
  const counts = new Map<string, { name: string; score: number }>();
  for (const book of books) for (const person of authorPeople(book.authorName)) {
    const key = authorIdentity(person), prior = counts.get(key) ?? { name: person, score: 0 };
    prior.score += book.readingStatus === 'READ' ? 3 : book.readingStatus === 'READING' ? 4 : 1; counts.set(key, prior);
  }
  return [...counts.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 3).map(author => author.name);
}
export function selectRecommendations(snapshot: ShoppingSnapshot, external: Recommendation[]) {
  const owned = new Set(snapshot.books.flatMap(book => [book.title, ...book.includedTitles].map(title => ownershipIdentity(title, book.authorName))));
  const wishes = new Set(snapshot.items.filter(item => item.wishlist).map(item => ownershipIdentity(item.title, item.authorName)));
  const isbns = new Set([...snapshot.books, ...snapshot.items.filter(item => item.wishlist)].flatMap(item => item.isbn13 ? [item.isbn13] : []));
  const seen = new Set([...owned, ...wishes]);
  const titleKey = (title: string) => ownershipIdentity(title.replace(/(?:\s*\([^)]*\b(?:book|series|novel|edition|paperback|hardcover|audiobook|unabridged)\b[^)]*\))+\s*$/i, ''), '').replace(/[^\p{L}\p{N}]/gu, '');
  const known = [...snapshot.books.flatMap(book => [book.title, ...book.includedTitles].map(title => ({ title, authorName: book.authorName }))), ...snapshot.items.filter(item => item.wishlist)];
  const alreadyKnown = (item: Recommendation) => known.some(book => titleKey(book.title) === titleKey(item.title) && authorPeople(book.authorName).some(person => authorPeople(item.authorName).some(author => authorIdentity(person) === authorIdentity(author))));
  const seenSeries = new Set<string>();
  const local: Recommendation[] = [];
  const position = (item: ShoppingSnapshot['items'][number]) => Math.min(...item.series.filter(link => link.confirmed && link.position !== null && Number.isFinite(Number(link.position))).map(link => Number(link.position)));
  for (const item of [...snapshot.items].sort((a, b) => position(a) - position(b) || a.title.localeCompare(b.title))) {
    if (item.ownedBookId || item.wishlist || item.needsReview) continue;
    const membership = item.series.find(link => link.confirmed && link.position !== null && Number.isFinite(Number(link.position)) && !seenSeries.has(link.id));
    if (!membership || /untitled|forthcoming/i.test(item.title) || (item.publicationYear !== null && item.publicationYear > Number(snapshot.syncedAt.slice(0, 4)))) continue;
    const identity = ownershipIdentity(item.title, item.authorName); if (seen.has(identity)) continue;
    seen.add(identity); seenSeries.add(membership.id);
    local.push({ id: item.id, title: item.title, authorName: item.authorName, isbn13: item.isbn13, publicationYear: item.publicationYear, coverUrl: item.coverUrl, note: '', reason: `Missing from ${membership.name} (#${membership.position}) in your saved catalog.`, source: 'catalog', sourceUrl: null });
    known.push({ title: item.title, authorName: item.authorName });
    if (local.length === 4) break;
  }
  const candidates: Recommendation[] = [];
  const authorCounts = new Map<string, number>();
  for (const item of external) {
    const identity = ownershipIdentity(item.title, item.authorName), author = authorIdentity(item.authorName);
    if (alreadyKnown(item) || seen.has(identity) || (item.isbn13 && isbns.has(item.isbn13)) || (authorCounts.get(author) ?? 0) >= 3) continue;
    if (item.publicationYear !== null && item.publicationYear > Number(snapshot.syncedAt.slice(0, 4))) continue;
    seen.add(identity); if (item.isbn13) isbns.add(item.isbn13); authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1); candidates.push(item); known.push(item);
  }
  return [...local, ...candidates].slice(0, 12);
}
