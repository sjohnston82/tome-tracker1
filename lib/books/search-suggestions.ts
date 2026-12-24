import type { SearchResult } from '@/lib/metadata/types';

export type SearchSuggestion = { value: string; detail?: string; keywords?: string; book?: SearchResult };
type Book = { title: string; authorName: string; isbn13?: string | null; isbn10?: string | null; includedTitles?: string[]; series?: { name: string }[] };
const key = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function bookSearchSuggestions(books: Book[]): SearchSuggestion[] {
  return books.flatMap(book => [
    { value: book.title, detail: book.authorName, keywords: [book.isbn13, book.isbn10].filter(Boolean).join(' ') },
    { value: book.authorName, detail: 'Author' },
    ...(book.includedTitles ?? []).map(title => ({ value: title, detail: `Included in ${book.title}` })),
    ...(book.series ?? []).map(series => ({ value: series.name, detail: 'Series' })),
  ]);
}

export function matchingSearchSuggestions(options: SearchSuggestion[], query: string, limit = 8): SearchSuggestion[] {
  const term = key(query);
  if (!term) return [];
  const unique = new Map<string, SearchSuggestion>();
  for (const option of options) {
    if (!option.value.trim() || !key(`${option.value} ${option.detail ?? ''} ${option.keywords ?? ''}`).includes(term)) continue;
    const identity = key(option.value);
    if (!unique.has(identity)) unique.set(identity, option);
  }
  const rank = (option: SearchSuggestion) => key(option.value).startsWith(term) ? 2 : key(option.value).includes(term) ? 1 : 0;
  return [...unique.values()].sort((a, b) => rank(b) - rank(a) || a.value.localeCompare(b.value)).slice(0, limit);
}

export async function catalogSearchSuggestions(query: string, signal: AbortSignal): Promise<SearchSuggestion[]> {
  const response = await fetch(`/api/lookup/search?q=${encodeURIComponent(query.trim())}`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Suggestions unavailable');
  const data = await response.json();
  return (data.results ?? []).slice(0, 8).map((book: SearchResult) => ({ value: book.title, detail: [book.authors?.join(' & '), book.publishedYear].filter(Boolean).join(' · '), book }));
}
