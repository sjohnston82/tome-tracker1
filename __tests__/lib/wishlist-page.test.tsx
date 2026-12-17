import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ owner: 'owner' as string | null, cached: vi.fn(), cache: vi.fn(), download: vi.fn() }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => mocks.owner }));
vi.mock('@/lib/offline/db', () => ({ cacheRevision: () => 0, cacheWishlistData: mocks.cache, getCachedWishlist: mocks.cached }));
vi.mock('@/lib/offline/covers', () => ({ downloadCovers: mocks.download }));
vi.mock('@/components/library/book-cover', () => ({ BookCover: ({ title }: { title: string }) => <span role="img" aria-label={`Cover of ${title}`} /> }));
import WishlistPage from '@/app/wishlist/page';
const item = { id: 'wish', title: 'A Wanted Book', authorName: 'An Author', isbn13: null, coverUrl: null, publicationYear: null, note: 'From YouTube', version: 0, identity: 'key', createdAt: '2026-12-12T12:00:00.000Z', updatedAt: '2026-12-12T12:00:00.000Z', ownedBookId: null };
const response = (body: unknown, ok = true) => ({ ok, json: async () => body });
beforeEach(() => { vi.resetAllMocks(); mocks.owner = 'owner'; mocks.cached.mockResolvedValue(null); mocks.cache.mockResolvedValue(true); mocks.download.mockResolvedValue({ downloaded: 1, failed: 0, unsupported: 0 }); vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('shopping wishlist flows', () => {
  it('searches, previews metadata, and saves only after confirming a note', async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => url.startsWith('/api/lookup') ? response({ results: [{ title: 'A Wanted Book', authors: ['An Author'], coverUrl: 'https://covers.openlibrary.org/b/id/123-M.jpg' }] }) : response(init?.method === 'POST' ? { added: true } : { items: [] }));
    vi.stubGlobal('fetch', fetcher); render(<WishlistPage />);
    await screen.findByText(/Your wishlist is empty/);
    fireEvent.change(screen.getByLabelText('Title, author, or ISBN'), { target: { value: 'A Wanted Book' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Search books' }).closest('form')!);
    fireEvent.click(await screen.findByRole('button', { name: /Choose A Wanted Book by An Author/ }));
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Shopping note'), { target: { value: 'Seen on YouTube' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Save wishlist book' }).closest('form')!);
    await screen.findByText('Wishlist saved.');
    expect((screen.getByLabelText('Title, author, or ISBN') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Enter manually' }));
    expect((screen.getByLabelText('Book title') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Shopping note') as HTMLTextAreaElement).value).toBe('');
    const write = fetcher.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(write[0]).toBe('/api/wishlist'); expect(JSON.parse(String(write[1]!.body))).toMatchObject({ title: 'A Wanted Book', authorName: 'An Author', note: 'Seen on YouTube' });
  });
  it('reviews a purchased edition before adding it, with no write on the first click', async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => response(init?.method ? { book: { id: 'owned' } } : { items: [item] }));
    vi.stubGlobal('fetch', fetcher); render(<WishlistPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bought it' }));
    expect(fetcher.mock.calls.filter(([, init]) => init?.method)).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Book title'), { target: { value: 'My actual edition' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Confirm and add to library' }).closest('form')!);
    await screen.findByText('Your copy was added to the library as Unread.');
    const write = fetcher.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(write[0]).toBe('/api/wishlist/wish'); expect(JSON.parse(String(write[1]!.body))).toMatchObject({ version: 0, title: 'My actual edition' });
  });
  it('browses cached notes offline and disables all writes and catalog search', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mocks.cached.mockResolvedValue({ items: [item], savedAt: '2026-12-12T12:00:00Z' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline')));
    render(<WishlistPage />);
    await screen.findByText('From YouTube');
    expect((screen.getByRole('button', { name: 'Bought it' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Search books' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Find in wishlist'), { target: { value: 'missing' } });
    await screen.findByText('No wishlist books match your search.');
  });
  it('shows owned matches and requires confirmation before removing wishlist data', async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => response(init?.method ? { removed: true } : { items: [{ ...item, ownedBookId: 'owned' }] }));
    vi.stubGlobal('fetch', fetcher); render(<WishlistPage />);
    expect((await screen.findByRole('link', { name: /Already owned/ })).getAttribute('href')).toBe('/library/book/owned');
    expect(screen.queryByRole('button', { name: 'Bought it' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(fetcher.mock.calls.filter(([, init]) => init?.method)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));
    await screen.findByText('Removed from wishlist.');
    expect(fetcher.mock.calls.find(([, init]) => init?.method === 'DELETE')?.[0]).toBe('/api/wishlist/wish');
  });
  it('does not read any cached account when no user is signed in', async () => {
    mocks.owner = null; const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); render(<WishlistPage />);
    await screen.findByText(/Your wishlist is empty/); expect(fetcher).not.toHaveBeenCalled(); expect(mocks.cached).not.toHaveBeenCalled();
  });
  it('discards a late response after switching accounts', async () => {
    let completeOld!: (value: ReturnType<typeof response>) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise(resolve => { completeOld = resolve; })).mockResolvedValue(response({ items: [] }));
    vi.stubGlobal('fetch', fetcher); const view = render(<WishlistPage />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    mocks.owner = 'other'; view.rerender(<WishlistPage />);
    await screen.findByText(/Your wishlist is empty/);
    await act(async () => { completeOld(response({ items: [{ ...item, note: 'Old account private note' }] })); });
    expect(screen.queryByText('Old account private note')).toBeNull();
    expect(mocks.cache.mock.calls.every(([, owner]) => owner === 'other')).toBe(true);
  });
  it('keeps the editor and entered details when a save is rejected', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => init?.method ? response({ message: 'This item changed elsewhere.' }, false) : response({ items: [item] })));
    render(<WishlistPage />); fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Shopping note'), { target: { value: 'My unsaved note' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Save wishlist book' }).closest('form')!);
    await screen.findByText('This item changed elsewhere.'); expect((screen.getByLabelText('Shopping note') as HTMLTextAreaElement).value).toBe('My unsaved note');
  });
});
