import { GENRES, DEFAULT_GENRES, MIN_RATING, MIN_RATINGS, type GenreId } from './genres';
import { englishEditionFields, preferredSearchCover, searchEditionsSchema } from '@/lib/metadata/search-edition-covers';
import { z } from 'zod';
import { getShoppingSnapshot } from '@/lib/shopping/service';
import { normalizeToIsbn13 } from '@/lib/books/isbn';
import { wishlistInput } from '@/lib/wishlist/validation';
import { authorIdentity, recommendationAuthors, selectRecommendations, type Recommendation } from './model';
import { withRecommendationSummaries } from './summaries';
const document = z.object({ key: z.string().regex(/^(?:\/works\/)?OL\d+W$/), title: z.string().trim().min(1).max(300), author_name: z.array(z.string().max(200)).min(1).max(12), isbn: z.array(z.string()).optional(), cover_i: z.number().int().positive().optional(), first_publish_year: z.number().int().positive().max(9999).optional(), subject: z.array(z.string()).optional(), ratings_average: z.number().finite().min(0).max(5).nullish(), ratings_count: z.number().int().nonnegative().nullish(), editions: z.unknown().optional() });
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
    return [{ ...input.data, id: `openlibrary:${key}`, reason, source: 'openlibrary' as const, sourceUrl: `https://openlibrary.org/works/${key}`, kind: 'author' as const }];
  });
}
export async function recommendationsByGenre(id: GenreId): Promise<Recommendation[]> {
  const genre = GENRES.find(genre => genre.id === id)!;
  const params = new URLSearchParams({ q: `subject:"${genre.subject}" language:eng ratings_count:[${MIN_RATINGS} TO *]`, sort: 'rating', lang: 'en', limit: '60', fields: `key,title,author_name,isbn,cover_i,first_publish_year,subject,ratings_average,ratings_count,${englishEditionFields}` });
  const response = await fetch(`https://openlibrary.org/search.json?${params}`, { signal: AbortSignal.timeout(7000), next: { revalidate: 3600 } });
  if (!response.ok) throw new Error(`${genre.name} suggestions could not be loaded.`);
  const data = await response.json(); if (!Array.isArray(data.docs)) throw new Error(`${genre.name} suggestions returned incomplete metadata.`);
  return data.docs.slice(0, 60).flatMap((value: unknown) => {
    const parsed = document.safeParse(value); if (!parsed.success) return [];
    const doc = parsed.data;
    if (doc.author_name.length !== 1 || doc.ratings_average == null || doc.ratings_count == null || doc.ratings_average < MIN_RATING || doc.ratings_count < MIN_RATINGS) return [];
    const normalize = (value: string) => value.toLocaleLowerCase('en').replace(/[_-]/g, ' ');
    if (!doc.subject?.some(subject => normalize(subject).includes(genre.subject))) return [];
    const editions = searchEditionsSchema.safeParse(doc.editions);
    const cover = preferredSearchCover({ cover_i: doc.cover_i, editions: editions.success ? editions.data : undefined }, doc.title);
    const input = wishlistInput.safeParse({ title: doc.title, authorName: doc.author_name[0], isbn13: cover?.isbn.map(normalizeToIsbn13).find(Boolean) ?? doc.isbn?.map(normalizeToIsbn13).find(Boolean) ?? null, coverUrl: cover ? `https://covers.openlibrary.org/b/id/${cover.coverId}-M.jpg` : null, publicationYear: doc.first_publish_year ?? null, note: '' });
    if (!input.success) return [];
    const key = doc.key.replace('/works/', '');
    return [{ ...input.data, id: `openlibrary:${key}`, reason: `A random ${genre.name.toLowerCase()} discovery from books rated at least ${MIN_RATING}/5 by ${MIN_RATINGS} or more Open Library readers. This book averages ${doc.ratings_average.toFixed(2)}/5 from ${doc.ratings_count.toLocaleString('en')} ratings. Chosen to help you explore this genre beyond books already owned or wishlisted.`, source: 'openlibrary' as const, sourceUrl: `https://openlibrary.org/works/${key}`, kind: 'genre' as const, genre: genre.name, rating: { average: doc.ratings_average, count: doc.ratings_count } }];
  });
}
export async function getRecommendations(userId: string, genres: GenreId[] = DEFAULT_GENRES) {
  const snapshot = await getShoppingSnapshot(userId);
  const names = recommendationAuthors(snapshot.books).slice(0, 1);
  const jobs = [...genres.map(id => ({ label: GENRES.find(genre => genre.id === id)!.name, run: () => recommendationsByGenre(id) })), ...names.map(name => ({ label: 'Author picks', run: () => recommendationsByAuthor(name, `Another book by ${name}, an author on your shelves. Selected because you collect this author; it does not assume you enjoyed their other books.`) }))];
  const results: PromiseSettledResult<Recommendation[]>[] = [];
  // Public metadata pools are cached; limit concurrent requests on a cold cache.
  for (let start = 0; start < jobs.length; start += 2) results.push(...await Promise.allSettled(jobs.slice(start, start + 2).map(job => job.run())));
  const suggestions = await withRecommendationSummaries(selectRecommendations(snapshot, results.flatMap(result => result.status === 'fulfilled' ? result.value : [])));
  const missingGenres = genres.flatMap(id => { const name = GENRES.find(genre => genre.id === id)!.name; return suggestions.some(item => item.kind === 'genre' && item.genre === name) ? [] : [name]; });
  return { userId, suggestions, generatedAt: snapshot.syncedAt, warning: results.some(result => result.status === 'rejected') ? `Some Open Library suggestions could not be loaded (${jobs.filter((_, index) => results[index].status === 'rejected').map(job => job.label).join(', ')}). Available results are still shown.` : null, missingGenres, hasLibrary: snapshot.books.length > 0 };
}
