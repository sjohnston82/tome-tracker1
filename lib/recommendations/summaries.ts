import { lookupWorkMetadata } from '@/lib/series/metadata';
import { normalizeCollectionIdentity } from '@/lib/import/collection-plan';
import type { Recommendation } from './model';

export const SUMMARY_LENGTH = 320;

export function summaryExcerpt(description: unknown, limit = SUMMARY_LENGTH): string | null {
  const value = typeof description === 'string' ? description : description && typeof description === 'object' && 'value' in description && typeof description.value === 'string' ? description.value : '';
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const text = value.slice(0, 50_000)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
      if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? match;
      const code = entity.slice(0, 2).toLowerCase() === '#x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
    }).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (text.length <= limit) return text;
  const prefix = text.slice(0, limit - 1);
  const boundary = prefix.lastIndexOf(' ');
  return `${(boundary > limit * .65 ? prefix.slice(0, boundary) : prefix).trimEnd()}…`;
}

async function findWork(item: Recommendation): Promise<string | null> {
  const known = /^https:\/\/openlibrary\.org\/works\/(OL\d+W)$/.exec(item.sourceUrl ?? '')?.[1];
  if (known) return known;
  if (item.source !== 'catalog') return null;
  const result = await lookupWorkMetadata(item.title, item.authorName);
  if (result.state !== 'matched') return null;
  const exact = result.candidates.filter(candidate => normalizeCollectionIdentity(candidate.title) === normalizeCollectionIdentity(item.title) && candidate.authors.some(author => normalizeCollectionIdentity(author) === normalizeCollectionIdentity(item.authorName)));
  return exact.length && /^OL\d+W$/.test(exact[0].openLibraryId) ? exact[0].openLibraryId : null;
}

export async function withRecommendationSummaries(items: Recommendation[]): Promise<Recommendation[]> {
  // Enrich only the final small selection, not the much larger discovery pools.
  const descriptions = new Map<string, Promise<string | null>>();
  const results: Recommendation[] = [];
  async function enrich(item: Recommendation): Promise<Recommendation> {
    try {
      const key = await findWork(item);
      if (!key) return { ...item, summary: null, summarySourceUrl: null };
      if (!descriptions.has(key)) descriptions.set(key, (async () => {
        const response = await fetch(`https://openlibrary.org/works/${key}.json`, { signal: AbortSignal.timeout(5000), redirect: 'error', next: { revalidate: 86400 }, headers: { Accept: 'application/json' } });
        if (!response.ok) return null;
        const work = await response.json();
        return summaryExcerpt(work?.description);
      })());
      const summary = await descriptions.get(key)!;
      return { ...item, summary, summarySourceUrl: summary ? `https://openlibrary.org/works/${key}` : null };
    } catch { return { ...item, summary: null, summarySourceUrl: null }; }
  }
  for (let index = 0; index < items.length; index += 3) results.push(...await Promise.all(items.slice(index, index + 3).map(enrich)));
  return results;
}
