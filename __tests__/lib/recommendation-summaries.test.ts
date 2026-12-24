// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('@/lib/series/metadata', () => ({ lookupWorkMetadata: mocks.lookup }));
import { summaryExcerpt, withRecommendationSummaries } from '@/lib/recommendations/summaries';
import type { Recommendation } from '@/lib/recommendations/model';
const item: Recommendation = { id: 'openlibrary:OL1W', title: 'A Novel', authorName: 'A Writer', isbn13: null, publicationYear: null, coverUrl: null, note: '', reason: 'Reason to recommend', source: 'openlibrary', sourceUrl: 'https://openlibrary.org/works/OL1W' };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); mocks.lookup.mockReset(); });
describe('recommendation metadata summaries', () => {
  it('accepts string/object descriptions, removes markup and truncates to 320 characters at a word boundary', () => {
    expect(summaryExcerpt({ value: '<p>A story &amp; its sequel.</p>\n[Details](https://example.com)' })).toBe('A story & its sequel. Details');
    expect(summaryExcerpt('<script>alert(1)</script><p>A safe story.</p>')).toBe('A safe story.');
    expect(summaryExcerpt({ other: 'No description' })).toBeNull();
    const text = summaryExcerpt('A story about a faraway world and its people. '.repeat(30))!;
    expect(text.length).toBeLessThanOrEqual(320); expect(text.endsWith('…')).toBe(true);
    expect(text).not.toContain('Reason to recommend');
  });
  it('fetches only a validated work URL, caches duplicate work lookups within the selection, and keeps recommendation metadata', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ description: { value: 'The real book summary.' } }) }); vi.stubGlobal('fetch', fetcher);
    const results = await withRecommendationSummaries([item, { ...item, id: 'another', kind: 'genre', rating: { average: 4.3, count: 50 } }]);
    expect(fetcher).toHaveBeenCalledOnce(); expect(fetcher.mock.calls[0][0]).toBe('https://openlibrary.org/works/OL1W.json');
    expect(results[1]).toMatchObject({ summary: 'The real book summary.', summarySourceUrl: item.sourceUrl, rating: { count: 50 } });
    expect(mocks.lookup).not.toHaveBeenCalled();
  });
  it('accepts only a confident exact title/author match for local series entries', async () => {
    mocks.lookup.mockResolvedValue({ state: 'matched', candidates: [{ openLibraryId: 'OL9W', title: 'A Novel', authors: ['A Writer'] }, { openLibraryId: 'OL8W', title: 'Unrelated', authors: ['A Writer'] }] });
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ description: 'Series summary.' }) }); vi.stubGlobal('fetch', fetcher);
    const [result] = await withRecommendationSummaries([{ ...item, source: 'catalog', sourceUrl: null }]);
    expect(mocks.lookup).toHaveBeenCalledWith('A Novel', 'A Writer'); expect(fetcher.mock.calls[0][0]).toBe('https://openlibrary.org/works/OL9W.json'); expect(result.summary).toBe('Series summary.');
    mocks.lookup.mockResolvedValue({ state: 'review', candidates: [] }); fetcher.mockClear();
    const [ambiguous] = await withRecommendationSummaries([{ ...item, source: 'catalog', sourceUrl: null }]);
    expect(ambiguous.summary).toBeNull(); expect(fetcher).not.toHaveBeenCalled();
  });
  it('returns an unavailable summary on missing metadata, provider failure or an unsafe source link', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('Provider unavailable')); vi.stubGlobal('fetch', fetcher);
    expect((await withRecommendationSummaries([item]))[0].summary).toBeNull();
    fetcher.mockResolvedValue({ ok: true, json: async () => ({ title: 'A Novel' }) });
    expect((await withRecommendationSummaries([item]))[0].summary).toBeNull();
    fetcher.mockClear();
    expect((await withRecommendationSummaries([{ ...item, sourceUrl: 'https://example.com/works/OL1W' }]))[0].summary).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
