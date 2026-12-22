// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ session: vi.fn(), snapshot: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }));
vi.mock('@/lib/shopping/service', () => ({ getShoppingSnapshot: mocks.snapshot }));
import { GET } from '@/app/api/recommendations/route';
import { middleware } from '@/middleware';
import { recommendationAuthors, selectRecommendations, type Recommendation } from '@/lib/recommendations/model';
import { recommendationsByAuthor, recommendationsByGenre } from '@/lib/recommendations/service';
import type { ShoppingSnapshot } from '@/lib/shopping/model';
const book = { id: 'copy', title: 'An Omnibus', authorName: 'A Writer', includedTitles: ['A Small Story'], isbn13: '9780451187840', isbn10: null, coverUrl: null, readingStatus: 'READ' };
const snapshot: ShoppingSnapshot = { userId: 'owner', syncedAt: '2026-12-20T12:00:00Z', books: [book], items: [] };
const suggestion = (title: string): Recommendation => ({ id: title, title, authorName: 'A Writer', isbn13: null, coverUrl: null, publicationYear: 2000, note: '', reason: 'More by A Writer.', source: 'openlibrary', sourceUrl: 'https://openlibrary.org/works/OL1W' });
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockResolvedValue({ userId: 'owner' }); mocks.snapshot.mockResolvedValue(snapshot); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('personal suggestions', () => {
  it('prioritizes read/current authors and understands shared-surname collaborations', () => {
    expect(recommendationAuthors([{ title: 'Read', authorName: 'Arkady & Boris Strugatsky', readingStatus: 'READ' }, { title: 'Unread', authorName: 'Other Person', readingStatus: 'UNREAD' }]).slice(0, 2)).toEqual(['Arkady Strugatsky', 'Boris Strugatsky']);
  });
  it('excludes owned works, omnibus contents, existing wishes and duplicate candidates', () => {
    const current = { ...snapshot, items: [{ ...suggestion('Wanted'), version: '', workId: null, wishlist: { id: 'wish', version: 0 }, series: [], needsReview: false, ownedBookId: null }] };
    const results = selectRecommendations(current, [suggestion('An Omnibus'), suggestion('A Small Story'), suggestion('Wanted'), suggestion('New Novel'), suggestion('New Novel'), suggestion('A Small Story (A Series, Book 2)'), suggestion('A Small Story (A Series Book 2) (A Series Book of Stories)'), { ...suggestion('Future'), publicationYear: 2029 }]);
    expect(results.map(item => item.title)).toEqual(['New Novel']);
  });
  it('offers one confirmed missing entry per series in position order and skips ambiguous matches', () => {
    const item = (title: string, position: number, needsReview = false) => ({ ...suggestion(title), id: title, version: '', wishlist: null, workId: title, series: [{ id: 'series', name: 'A Series', position, confirmed: true }], needsReview, ownedBookId: null });
    const results = selectRecommendations({ ...snapshot, items: [item('Later', 8), item('Earlier', 2)] }, []);
    expect(results.map(item => item.title)).toEqual(['Earlier']);
  });
  it('validates provider records, exact authors, ISBNs and safe covers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ docs: [ { key: '/works/OL1W', title: 'Novel', author_name: ['A Writer'], cover_i: 123, isbn: ['9780451187840'] }, { key: '/works/OL3W', title: 'Narrated Edition', author_name: ['A Writer', 'A Narrator'] }, { key: '/works/OL2W', title: 'Wrong Author', author_name: ['Other Writer'] }, { key: 'javascript:bad', title: 'Unsafe', author_name: ['A Writer'] }, { title: 'Incomplete' } ] }) }));
    const results = await recommendationsByAuthor('A Writer', 'An author on your shelves.');
    expect(results).toHaveLength(1); expect(results[0]).toMatchObject({ title: 'Novel', sourceUrl: 'https://openlibrary.org/works/OL1W', coverUrl: 'https://covers.openlibrary.org/b/id/123-M.jpg' });
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain('language%3Aeng');
  });
  it('requires authentication and derives the private owner from the session', async () => {
    mocks.session.mockResolvedValue(null); expect((await GET(new NextRequest('http://localhost/api/recommendations'))).status).toBe(401); expect(mocks.snapshot).not.toHaveBeenCalled();
    expect((await middleware(new NextRequest('http://localhost/recommendations'))).status).toBe(307);
    mocks.session.mockResolvedValue({ userId: 'owner' }); vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const response = await GET(new NextRequest('http://localhost/api/recommendations?userId=other'));
    expect(response.headers.get('cache-control')).toBe('private, no-store'); expect(mocks.snapshot).toHaveBeenCalledWith('owner'); expect((await response.json()).warning).toMatch(/could not be loaded/);
  });
  it('offers genre discovery even for a new account, with an honest empty state when no matches qualify', async () => {
    mocks.snapshot.mockResolvedValue({ ...snapshot, books: [] }); const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ docs: [] }) }); vi.stubGlobal('fetch', fetcher);
    const response = await GET(new NextRequest('http://localhost/api/recommendations')); expect(await response.json()).toMatchObject({ suggestions: [], hasLibrary: false }); expect(fetcher).toHaveBeenCalledTimes(4); expect(fetcher.mock.calls.every(([url]) => String(url).includes('subject'))).toBe(true);
  });
});

describe('rated genre discovery and gap selection', () => {
  const rated = (title: string, genre: string, authorName = title + ' Writer'): Recommendation => ({ ...suggestion(title), authorName, kind: 'genre', genre, rating: { average: 4.4, count: 70 } });
  it('returns a small balanced mix and samples eligible pools rather than always taking the first books', () => {
    const pools = ['Fantasy', 'Science fiction', 'Mystery', 'Historical fiction'].flatMap(genre => Array.from({ length: 8 }, (_, index) => rated(`${genre} ${index}`, genre)));
    const first = selectRecommendations(snapshot, pools, () => 0), other = selectRecommendations(snapshot, pools, () => .99);
    expect(first).toHaveLength(8); for (const genre of ['Fantasy', 'Science fiction', 'Mystery', 'Historical fiction']) expect(first.filter(item => item.genre === genre)).toHaveLength(2);
    expect(first.map(item => item.id)).not.toEqual(other.map(item => item.id)); expect(new Set(first.map(item => item.id)).size).toBe(8);
  });
  it('filters owned and wishlisted books before sampling and prevents one author dominating genre picks', () => {
    const current = { ...snapshot, items: [{ ...suggestion('Wanted'), version: '', wishlist: { id: 'wish', version: 0 }, workId: null, series: [], needsReview: false, ownedBookId: null }] };
    const pools = [rated('An Omnibus', 'Fantasy', 'A Writer'), rated('A Small Story (A Novel)', 'Fantasy', 'A Writer'), rated('Wanted', 'Fantasy', 'A Writer'), ...Array.from({ length: 8 }, (_, index) => rated('New ' + index, index < 4 ? 'Fantasy' : 'Mystery', 'One Writer')), rated('Another Novel', 'Mystery', 'Other Writer')];
    const results = selectRecommendations(current, pools, () => .99);
    expect(results.some(item => ['An Omnibus', 'A Small Story (A Novel)', 'Wanted'].includes(item.title))).toBe(false);
    expect(results.filter(item => item.authorName === 'One Writer')).toHaveLength(2);
    expect(results.some(item => item.title === 'Another Novel')).toBe(true);
  });
  it('requires real averages, enough votes and a matching genre, with English edition artwork preferred', async () => {
    const doc = { key: '/works/OL1W', title: 'Rated Novel', author_name: ['A Writer'], ratings_average: 4.2, ratings_count: 20, subject: ['Fantasy fiction'], cover_i: 100, editions: { docs: [{ title: 'Rated Novel', language: ['ger'], cover_i: 200 }, { title: 'Rated Novel', language: ['eng'], cover_i: 300 }] } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ docs: [doc, { ...doc, ratings_count: 19 }, { ...doc, ratings_average: 3.99 }, { ...doc, ratings_average: null }, { ...doc, ratings_average: 6 }, { ...doc, subject: ['Cookery'] }, { ...doc, author_name: ['A Writer', 'Narrator'] }] }) }));
    const results = await recommendationsByGenre('fantasy'); expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: 'genre', genre: 'Fantasy', rating: { average: 4.2, count: 20 }, coverUrl: 'https://covers.openlibrary.org/b/id/300-M.jpg' }); expect(results[0].reason).toContain('4.20/5 from 20 ratings');
    const query = new URL(String(vi.mocked(fetch).mock.calls[0][0])).searchParams; expect(query.get('sort')).toBe('rating'); expect(query.get('q')).toContain('ratings_count:[20 TO *]');
  });
  it('does not skip an ambiguous, wishlisted or unreleased first gap to recommend a later installment', () => {
    const item = (title: string, position: number, changes = {}) => ({ ...suggestion(title), id: title, version: '', wishlist: null, workId: title, series: [{ id: 'series', name: 'A Series', position, confirmed: true }], needsReview: false, ownedBookId: null, ...changes });
    for (const changes of [{ needsReview: true }, { wishlist: { id: 'wish', version: 0 } }, { publicationYear: 2030 }]) expect(selectRecommendations({ ...snapshot, items: [item('First', 1, changes), item('Later', 2)] }, [])).toHaveLength(0);
  });
  it('uses imported numbered gaps while clearly flagging their unverified order', () => {
    const missing = { ...suggestion('Imported Gap'), version: '', wishlist: null, workId: 'work', series: [{ id: 'series', name: 'A Series', position: 2, confirmed: false }], needsReview: false, ownedBookId: null };
    const results = selectRecommendations({ ...snapshot, items: [missing] }, []); expect(results[0].kind).toBe('series'); expect(results[0].reason).toContain('order has not been verified'); expect(results[0].reason).toContain('(#2)');
  });
  it('bounds and validates genre queries before loading private or remote data', async () => {
    for (const query of ['genre=unknown', 'genre=fantasy&genre=fantasy', 'genre=fantasy&genre=mystery&genre=horror&genre=romance&genre=thriller']) expect((await GET(new NextRequest('http://localhost/api/recommendations?' + query))).status).toBe(400);
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });
});
