// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ session: vi.fn(), snapshot: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }));
vi.mock('@/lib/shopping/service', () => ({ getShoppingSnapshot: mocks.snapshot }));
import { GET } from '@/app/api/recommendations/route';
import { middleware } from '@/middleware';
import { recommendationAuthors, selectRecommendations, type Recommendation } from '@/lib/recommendations/model';
import { recommendationsByAuthor } from '@/lib/recommendations/service';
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
    const results = selectRecommendations({ ...snapshot, items: [item('Later', 8), item('Ambiguous', 1, true), item('Earlier', 2)] }, []);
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
  it('provides an honest empty state without querying metadata for a new account', async () => {
    mocks.snapshot.mockResolvedValue({ ...snapshot, books: [] }); const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    const response = await GET(new NextRequest('http://localhost/api/recommendations')); expect(await response.json()).toMatchObject({ suggestions: [], hasLibrary: false }); expect(fetcher).not.toHaveBeenCalled();
  });
});
