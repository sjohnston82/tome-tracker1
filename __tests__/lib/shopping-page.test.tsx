import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ data: {} as any, buy: vi.fn(), refresh: vi.fn(), prepare: vi.fn() }));
vi.mock('@/lib/shopping/use-shopping', () => ({ useShopping: () => ({ owner: 'owner', loading: false, online: true, busy: false, error: '', message: '', covers: { saved: 1, total: 2 }, refresh: mocks.refresh, prepare: mocks.prepare, rememberCover: vi.fn(), buy: mocks.buy, ...mocks.data }) }));
vi.mock('@/components/library/book-cover', () => ({ BookCover: ({ title }: { title: string }) => <span role="img" aria-label={title} /> }));
vi.mock('@/components/series/reference-cover', () => ({ ReferenceCover: ({ title }: { title: string }) => <span role="img" aria-label={title} /> }));
vi.mock('@/components/wishlist/cover-options', () => ({ WishlistCoverOptions: () => null }));
import ShoppingPage from '@/app/shopping/page';
const item = { id: 'work:work', version: 'a'.repeat(64), workId: 'work', wishlist: null, title: 'Missing Book', authorName: 'A Writer', isbn13: null, coverUrl: null, publicationYear: 2000, note: 'From a video', series: [{ id: 'series', name: 'A Series', position: 2, confirmed: true }], needsReview: false, ownedBookId: null };
beforeEach(() => { vi.resetAllMocks(); mocks.buy.mockResolvedValue(true); mocks.data = { data: { cached: false, savedAt: '2026-12-18T12:00:00Z', snapshot: { syncedAt: '2026-12-18T12:00:00Z', items: [item], books: [{ id: 'copy', title: 'An Omnibus', authorName: 'A Writer', isbn13: null, isbn10: null, coverUrl: null, readingStatus: 'READ', includedTitles: ['A Small Story'] }] } } }; });
afterEach(cleanup);
describe('bookshop browsing', () => {
  it('shows wanted books and shopping notes, with no purchase until the edition review is submitted', async () => {
    render(<ShoppingPage />); expect(screen.getByText('Missing Book')).toBeDefined(); expect(screen.getByText('From a video')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Bought it' })); expect(mocks.buy).not.toHaveBeenCalled(); expect(document.activeElement).toBe(screen.getByLabelText('Title of your copy'));
    fireEvent.change(screen.getByLabelText('Title of your copy'), { target: { value: 'My actual edition' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm purchase' }));
    await waitFor(() => expect(mocks.buy).toHaveBeenCalledOnce()); expect(mocks.buy.mock.calls[0][1].title).toBe('My actual edition');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Review your purchased copy' })).toBeNull());
  });
  it('keeps a rejected purchase review available for correction', async () => {
    mocks.buy.mockResolvedValue(false); render(<ShoppingPage />); fireEvent.click(screen.getByRole('button', { name: 'Bought it' }));
    fireEvent.change(screen.getByLabelText('Title of your copy'), { target: { value: 'Keep this edition' } }); fireEvent.click(screen.getByRole('button', { name: 'Confirm purchase' }));
    await waitFor(() => expect(mocks.buy).toHaveBeenCalledOnce()); expect((screen.getByLabelText('Title of your copy') as HTMLInputElement).value).toBe('Keep this edition');
  });
  it('finds an owned omnibus through a contained title', () => {
    render(<ShoppingPage />); fireEvent.click(screen.getByText('Do I already own it?')); fireEvent.change(screen.getByLabelText('Search your shelves'), { target: { value: 'A Small Story' } });
    expect(screen.getByRole('link', { name: 'An Omnibus' }).getAttribute('href')).toBe('/library/book/copy'); expect(screen.getByText('Includes: A Small Story')).toBeDefined();
  });
  it('disables purchases while browsing a saved offline snapshot', () => {
    mocks.data.online = false; mocks.data.data.cached = true; render(<ShoppingPage />);
    expect((screen.getByRole('button', { name: 'Bought it' }) as HTMLButtonElement).disabled).toBe(true); expect(screen.getByText('Browsing offline')).toBeDefined(); expect((screen.getByRole('button', { name: 'Save for shopping' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
