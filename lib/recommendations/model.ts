import { ownershipIdentity } from '@/lib/series/catalog-view';
import { authorPeople } from '@/lib/books/author-sort';
import type { WishlistInput } from '@/lib/wishlist/validation';
import type { ShoppingSnapshot } from '@/lib/shopping/model';
export type ReadingSeed = { title: string; authorName: string; readingStatus: string };
export type Recommendation = WishlistInput & { id: string; reason: string; summary?: string | null; summarySourceUrl?: string | null; source: 'catalog' | 'openlibrary'; sourceUrl: string | null; kind?: 'genre' | 'series' | 'author'; genre?: string; rating?: { average: number; count: number }; workId?: string | null };
export const authorIdentity = (name: string) => ownershipIdentity('', name);
export function recommendationAuthors(books: ReadingSeed[]) {
  const counts = new Map<string, { name: string; score: number }>();
  for (const book of books) for (const person of authorPeople(book.authorName)) {
    const key = authorIdentity(person), prior = counts.get(key) ?? { name: person, score: 0 };
    prior.score += book.readingStatus === 'READ' ? 3 : book.readingStatus === 'READING' ? 4 : 1; counts.set(key, prior);
  }
  return [...counts.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 3).map(author => author.name);
}
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) { const other = Math.floor(random() * (index + 1)); [result[index], result[other]] = [result[other], result[index]]; }
  return result;
}
export function selectRecommendations(snapshot: ShoppingSnapshot, external: Recommendation[], random: () => number = Math.random) {
  const owned = new Set(snapshot.books.flatMap(book => [book.title, ...book.includedTitles].map(title => ownershipIdentity(title, book.authorName))));
  const wishes = new Set(snapshot.items.filter(item => item.wishlist).map(item => ownershipIdentity(item.title, item.authorName)));
  const isbns = new Set([...snapshot.books, ...snapshot.items.filter(item => item.wishlist)].flatMap(item => item.isbn13 ? [item.isbn13] : []));
  const seen = new Set([...owned, ...wishes]);
  const titleKey = (title: string) => ownershipIdentity(title.replace(/(?:\s*\([^)]*\b(?:book|series|novel|edition|paperback|hardcover|audiobook|unabridged)\b[^)]*\))+\s*$/i, ''), '').replace(/[^\p{L}\p{N}]/gu, '');
  const known = [...snapshot.books.flatMap(book => [book.title, ...book.includedTitles].map(title => ({ title, authorName: book.authorName }))), ...snapshot.items.filter(item => item.wishlist)];
  const alreadyKnown = (item: Recommendation) => known.some(book => titleKey(book.title) === titleKey(item.title) && authorPeople(book.authorName).some(person => authorPeople(item.authorName).some(author => authorIdentity(person) === authorIdentity(author))));
  const local: Recommendation[] = [];
  const groups = new Map<string, { item: ShoppingSnapshot['items'][number]; link: ShoppingSnapshot['items'][number]['series'][number] }[]>();
  for (const item of snapshot.items) {
    if (item.ownedBookId) continue;
    for (const link of item.series) {
      if (link.position === null || !Number.isFinite(Number(link.position))) continue;
      const entries = groups.get(link.id) ?? []; entries.push({ item, link }); groups.set(link.id, entries);
    }
  }
  const firstMissing = [...groups.values()].flatMap(entries => {
    entries.sort((a, b) => Number(a.link.position) - Number(b.link.position) || a.item.title.localeCompare(b.item.title));
    const first = entries[0], { item } = first;
    // Never jump past an ambiguous, wishlisted or unreleased first gap and call a later book "next".
    return item.wishlist || item.needsReview || /untitled|forthcoming/i.test(item.title) || (item.publicationYear !== null && item.publicationYear > Number(snapshot.syncedAt.slice(0, 4))) ? [] : [first];
  });
  for (const { item, link } of shuffle(firstMissing, random)) {
    const identity = ownershipIdentity(item.title, item.authorName); if (seen.has(identity)) continue;
    seen.add(identity);
    local.push({ id: item.id, title: item.title, authorName: item.authorName, isbn13: item.isbn13, publicationYear: item.publicationYear, coverUrl: item.coverUrl, note: '', reason: `The earliest missing numbered book in your ${link.name} catalog (#${link.position}). ${link.confirmed ? 'Its position is confirmed in your catalog.' : 'Its order has not been verified; check before buying.'} This fills a collection gap, rather than assuming you have read the earlier books.`, source: 'catalog', sourceUrl: null, kind: 'series', workId: item.workId });
    known.push({ title: item.title, authorName: item.authorName });
    if (local.length === 3) break;
  }
  const candidates: Recommendation[] = [];
  const authorCounts = new Map<string, number>();
  const genrePools = new Map<string, Recommendation[]>();
  for (const item of external.filter(item => item.kind === 'genre')) { const genre = item.genre ?? ''; const pool = genrePools.get(genre) ?? []; pool.push(item); genrePools.set(genre, pool); }
  const genrePicks: Recommendation[] = [];
  // Round-robin keeps a large genre pool from crowding out smaller ones.
  const pools = [...genrePools.values()].map(pool => shuffle(pool, random));
  for (let round = 0; round < 2; round++) for (const pool of pools) {
    while (pool.length) {
      const item = pool.shift()!, identity = ownershipIdentity(item.title, item.authorName);
      if (alreadyKnown(item) || seen.has(identity) || (item.isbn13 && isbns.has(item.isbn13)) || (item.publicationYear !== null && item.publicationYear > Number(snapshot.syncedAt.slice(0, 4))) || (authorCounts.get(authorIdentity(item.authorName)) ?? 0) >= 2) continue;
      authorCounts.set(authorIdentity(item.authorName), (authorCounts.get(authorIdentity(item.authorName)) ?? 0) + 1);
      seen.add(identity); if (item.isbn13) isbns.add(item.isbn13); genrePicks.push(item); known.push(item); break;
    }
  }
  for (const item of external.filter(item => item.kind !== 'genre')) {
    const identity = ownershipIdentity(item.title, item.authorName), author = authorIdentity(item.authorName);
    if (alreadyKnown(item) || seen.has(identity) || (item.isbn13 && isbns.has(item.isbn13)) || (authorCounts.get(author) ?? 0) >= 3) continue;
    if (item.publicationYear !== null && item.publicationYear > Number(snapshot.syncedAt.slice(0, 4))) continue;
    seen.add(identity); if (item.isbn13) isbns.add(item.isbn13); authorCounts.set(author, (authorCounts.get(author) ?? 0) + 1); candidates.push(item); known.push(item);
  }
  return [...local, ...genrePicks, ...candidates].slice(0, 12);
}
