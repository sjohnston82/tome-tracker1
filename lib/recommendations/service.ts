import { z } from 'zod';
import { getShoppingSnapshot } from '@/lib/shopping/service';
import { normalizeToIsbn13 } from '@/lib/books/isbn';
import { wishlistInput } from '@/lib/wishlist/validation';
import { authorIdentity, recommendationAuthors, selectRecommendations, type Recommendation } from './model';
const document = z.object({ key: z.string().regex(/^(?:\/works\/)?OL\d+W$/), title: z.string().trim().min(1).max(300), author_name: z.array(z.string().max(200)).min(1).max(12), isbn: z.array(z.string()).optional(), cover_i: z.number().int().positive().optional(), first_publish_year: z.number().int().positive().max(9999).optional() });
export async function recommendationsByAuthor(name: string, reason: string): Promise<Recommendation[]> {
  const params = new URLSearchParams({ author: name, q: 'language:eng', lang: 'en', limit: '30', fields: 'key,title,author_name,isbn,cover_i,first_publish_year' });
  const response = await fetch(`https://openlibrary.org/search.json?${params}`, { signal: AbortSignal.timeout(7000), next: { revalidate: 3600 } });
  if (!response.ok) throw new Error('Book suggestions could not be loaded from Open Library.');
  const data = await response.json(); if (!Array.isArray(data.docs)) throw new Error('Book suggestions returned incomplete metadata.');
  return data.docs.slice(0, 30).flatMap((value: unknown) => {
    const parsed = document.safeParse(value); if (!parsed.success) return [];
    const doc = parsed.data;
    // Author search is fuzzy: verify the author before explaining a suggestion.
    if (doc.author_name.length !== 1) return []; // Multiple names may include narrators/editors; roles are unavailable here.
    if (!doc.author_name.some(person => authorIdentity(person) === authorIdentity(name))) return [];
    const input = wishlistInput.safeParse({ title: doc.title, authorName: doc.author_name.join(' & '), isbn13: doc.isbn?.map(normalizeToIsbn13).find(Boolean) ?? null, coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null, publicationYear: doc.first_publish_year ?? null, note: '' });
    if (!input.success) return [];
    const key = doc.key.replace('/works/', '');
    return [{ ...input.data, id: `openlibrary:${key}`, reason, source: 'openlibrary' as const, sourceUrl: `https://openlibrary.org/works/${key}` }];
  });
}
export async function getRecommendations(userId: string) {
  const snapshot = await getShoppingSnapshot(userId);
  const names = recommendationAuthors(snapshot.books);
  const results = await Promise.allSettled(names.map(name => {
    const books = snapshot.books.filter(book => book.authorName.split(/\s+(?:&|and)\s+/).some(person => authorIdentity(person) === authorIdentity(name)));
    const read = books.some(book => ['READ', 'READING'].includes(book.readingStatus));
    return recommendationsByAuthor(name, read ? `More by ${name}, an author you've read or are reading.` : `More by ${name}, an author on your shelves.`);
  }));
  const suggestions = selectRecommendations(snapshot, results.flatMap(result => result.status === 'fulfilled' ? result.value : []));
  return { suggestions, generatedAt: snapshot.syncedAt, warning: results.some(result => result.status === 'rejected') ? 'Some Open Library suggestions could not be loaded. Available catalog and author suggestions are still shown.' : null, hasLibrary: snapshot.books.length > 0 };
}
