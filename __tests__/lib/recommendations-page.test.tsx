import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ owner: 'owner' as string | null }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => mocks.owner }));
vi.mock('@/components/library/book-cover', () => ({ BookCover: ({ title }: { title: string }) => <span role="img" aria-label={title} /> }));
import RecommendationsPage from '@/app/recommendations/page';
const item = { id: 'ol:1', title: 'New Novel', authorName: 'A Writer', isbn13: null, coverUrl: null, publicationYear: 2000, note: '', reason: 'An author on your shelves.', source: 'openlibrary', sourceUrl: null };
const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data });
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
