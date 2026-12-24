import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ owner: 'owner' as string | null }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => mocks.owner }));
vi.mock('@/components/series/reference-cover', () => ({ ReferenceCover: ({ title }: { title: string }) => <span role="img" aria-label={title} /> }));
vi.mock('@/components/library/book-cover', () => ({ BookCover: ({ title }: { title: string }) => <span role="img" aria-label={title} /> }));
import RecommendationsPage from '@/app/recommendations/page';
const item = { id: 'ol:1', title: 'New Novel', authorName: 'A Writer', isbn13: null, coverUrl: null, publicationYear: 2000, note: '', reason: 'An author on your shelves.', source: 'openlibrary', sourceUrl: null };
const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => typeof data === 'object' && data !== null && 'suggestions' in data ? { userId: mocks.owner, ...data } : data });
beforeEach(() => { mocks.owner = 'owner'; vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('recommendation saves', () => {
  it('adds to the wishlist only after a click and reports existing details preserved', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ suggestions: [item] })).mockResolvedValueOnce(response({ item: { id: 'wish' }, added: false })); vi.stubGlobal('fetch', fetcher);
    render(<RecommendationsPage />); await screen.findByText('New Novel'); expect(fetcher).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Add to wishlist' }));
    await screen.findByText(/Existing notes and details were kept/); expect(screen.getByRole('button', { name: 'On your wishlist' }).hasAttribute('disabled')).toBe(true);
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({ title: 'New Novel', authorName: 'A Writer', note: '' });
  });
  it('retains suggestions and permits retry after a failed save', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ suggestions: [item] })).mockResolvedValueOnce(response({ message: 'Save failed' }, 503)));
    render(<RecommendationsPage />); fireEvent.click(await screen.findByRole('button', { name: 'Add to wishlist' })); await screen.findByRole('alert');
    expect(screen.getByText('New Novel')).toBeDefined(); expect(screen.getByRole('button', { name: 'Add to wishlist' }).hasAttribute('disabled')).toBe(false);
  });
  it('hides a former account response after the owner changes', async () => {
    let finish!: (value: unknown) => void;
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(response({ suggestions: [] })));
    const { rerender } = render(<RecommendationsPage />); mocks.owner = 'other'; rerender(<RecommendationsPage />);
    finish(response({ suggestions: [item] })); await waitFor(() => expect(screen.queryByText('Finding a few books for you…')).toBeNull()); expect(screen.queryByText('New Novel')).toBeNull();
  });
  it('does not fetch or allow wishlist writes offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); render(<RecommendationsPage />);
    await screen.findByText(/Connect to the internet/); expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('genre controls and book summaries', () => {
  it('shows metadata summaries instead of recommendation reasons, with an honest missing-summary fallback', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ suggestions: [{ ...item, kind: 'genre', genre: 'Fantasy', summary: 'A traveler discovers a world of forgotten stories…', rating: { average: 4.5, count: 100 } }, { ...item, id: 'work:gap', title: 'Series Gap', kind: 'series', workId: 'work', reason: 'First missing numbered entry (#2). Order is unverified.' }] })));
    render(<RecommendationsPage />); await screen.findByText('New Novel'); expect(screen.getByRole('region', { name: 'Discover by genre' })).toBeDefined(); expect(screen.getByRole('region', { name: 'Next missing in your series' })).toBeDefined(); expect(screen.getByText('4.50/5 · 100 Open Library ratings')).toBeDefined(); expect(screen.getAllByText('About the book')).toHaveLength(2); expect(screen.getByText('A traveler discovers a world of forgotten stories…')).toBeDefined(); expect(screen.getByText('No book summary is available from the metadata.')).toBeDefined(); expect(screen.queryByText('Why this pick')).toBeNull(); expect(screen.queryByText(/Order is unverified/)).toBeNull();
  });
  it('applies genre changes only on refresh and limits selection to four', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ suggestions: [] })); vi.stubGlobal('fetch', fetcher); render(<RecommendationsPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh suggestions' }).hasAttribute('disabled')).toBe(false));
    expect((screen.getByRole('checkbox', { name: 'Horror' }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Fantasy$/ })); fireEvent.click(screen.getByRole('checkbox', { name: /^Horror$/ })); expect(fetcher).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh suggestions' })); await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const genres = new URL(fetcher.mock.calls[1][0], 'http://localhost').searchParams.getAll('genre'); expect(genres).toContain('horror'); expect(genres).not.toContain('fantasy'); expect(genres).toHaveLength(4);
  });
});

it('rejects a successful response belonging to another account', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ userId: 'other', suggestions: [item] })));
  render(<RecommendationsPage />); await screen.findByText(/response belongs to a different account/); expect(screen.queryByText('New Novel')).toBeNull();
});
