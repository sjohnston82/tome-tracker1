import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    render(<ShoppingPage />); fireEvent.click(screen.getByRole('button', { name: /A Series/ })); expect(screen.getByText('Missing Book')).toBeDefined(); expect(screen.getByText('From a video')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Bought it' })); expect(mocks.buy).not.toHaveBeenCalled(); expect(document.activeElement).toBe(screen.getByLabelText('Title of your copy'));
    fireEvent.change(screen.getByLabelText('Title of your copy'), { target: { value: 'My actual edition' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm purchase' }));
    await waitFor(() => expect(mocks.buy).toHaveBeenCalledOnce()); expect(mocks.buy.mock.calls[0][1].title).toBe('My actual edition');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Review your purchased copy' })).toBeNull());
  });
  it('keeps a rejected purchase review available for correction', async () => {
    mocks.buy.mockResolvedValue(false); render(<ShoppingPage />); fireEvent.click(screen.getByRole('button', { name: /A Series/ })); fireEvent.click(screen.getByRole('button', { name: 'Bought it' }));
    fireEvent.change(screen.getByLabelText('Title of your copy'), { target: { value: 'Keep this edition' } }); fireEvent.click(screen.getByRole('button', { name: 'Confirm purchase' }));
    await waitFor(() => expect(mocks.buy).toHaveBeenCalledOnce()); expect((screen.getByLabelText('Title of your copy') as HTMLInputElement).value).toBe('Keep this edition');
  });
  it('finds an owned omnibus through a contained title', () => {
    render(<ShoppingPage />); fireEvent.click(screen.getByText('Do I already own it?')); fireEvent.change(screen.getByLabelText('Search your shelves'), { target: { value: 'A Small Story' } });
    expect(screen.getByRole('link', { name: 'An Omnibus' }).getAttribute('href')).toBe('/library/book/copy'); expect(screen.getByText('Includes: A Small Story')).toBeDefined();
  });
  it('disables purchases while browsing a saved offline snapshot', () => {
    mocks.data.online = false; mocks.data.data.cached = true; render(<ShoppingPage />); fireEvent.click(screen.getByRole('button', { name: /A Series/ }));
    expect((screen.getByRole('button', { name: 'Bought it' }) as HTMLButtonElement).disabled).toBe(true); expect(screen.getByText('Browsing offline')).toBeDefined(); expect((screen.getByRole('button', { name: 'Save for shopping' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('wishlist-first series browsing', () => {
  it('shows wishlist picks first and mounts series covers only when expanded', () => {
    mocks.data.data.snapshot.items.push({ ...item, id: 'wishlist:pick', workId: null, title: 'My Wishlist Pick', wishlist: { id: 'pick', version: 1 }, series: [] });
    render(<ShoppingPage />);
    const wishes = screen.getByRole('region', { name: 'Wishlist books' });
    const series = screen.getByRole('region', { name: 'Series with missing books' });
    expect(within(wishes).getByText('My Wishlist Pick')).toBeDefined();
    expect(wishes.compareDocumentPosition(series) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Missing Book' })).toBeNull();
    const toggle = screen.getByRole('button', { name: /A Series/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('img', { name: 'Missing Book' })).toBeDefined();
    fireEvent.click(toggle);
    expect(screen.queryByRole('img', { name: 'Missing Book' })).toBeNull();
  });
  it('searches collapsed series and orders their missing books by series position', () => {
    mocks.data.data.snapshot.items = [{ ...item, title: 'Second Book' }, { ...item, id: 'work:first', title: 'First Book', series: [{ ...item.series[0], position: 1 }] }];
    render(<ShoppingPage />);
    fireEvent.change(screen.getByLabelText('Find a wanted book'), { target: { value: 'Second Book' } });
    expect(screen.getByRole('button', { name: /A Series.*1 missing/ })).toBeDefined();
    expect(screen.queryByText('Second Book')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /A Series/ }));
    expect(screen.getByText('Second Book')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Find a wanted book'), { target: { value: '' } });
    const titles = within(screen.getByRole('region', { name: 'Series with missing books' })).getAllByRole('heading', { level: 3 });
    expect(titles.slice(1).map(heading => heading.textContent)).toEqual(['First Book', 'Second Book']);
  });
  it('retains wishlist and overlapping series memberships without listing owned copies as missing', () => {
    mocks.data.data.snapshot.items = [{ ...item, wishlist: { id: 'pick', version: 1 }, series: [...item.series, { id: 'other', name: 'Other Series', position: null, confirmed: false }] }, { ...item, id: 'wishlist:owned', title: 'Owned Pick', wishlist: { id: 'owned', version: 1 }, ownedBookId: 'copy' }];
    render(<ShoppingPage />);
    expect(within(screen.getByRole('region', { name: 'Wishlist books' })).getByText('Missing Book')).toBeDefined();
    expect(screen.getByRole('button', { name: /A Series.*1 missing/ })).toBeDefined();
    expect(screen.getByRole('button', { name: /Other Series.*1 missing/ })).toBeDefined();
    fireEvent.click(screen.getByLabelText('Include already owned wishlist books'));
    expect(screen.getByRole('link', { name: 'Already owned — view copy' })).toBeDefined();
    expect(screen.getByRole('button', { name: /A Series.*1 missing/ })).toBeDefined();
    fireEvent.change(screen.getByLabelText('Shopping list source'), { target: { value: 'wishlist' } });
    expect(screen.queryByRole('region', { name: 'Series with missing books' })).toBeNull();
  });
});
