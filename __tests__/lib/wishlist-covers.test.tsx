import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WishlistCoverOptions } from '@/components/wishlist/cover-options';
vi.mock('@/components/library/book-cover', () => ({ BookCover: ({ title }: { title: string }) => <span role="img" aria-label={title} /> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const option = { url: 'https://covers.openlibrary.org/b/id/123-L.jpg', title: 'A novel', authors: ['An Author'], exactIsbn: false, source: 'Open Library', language: 'en' };
describe('wishlist reference covers', () => {
  it('loads options for a coverless book and applies only the explicitly chosen picture', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ options: [option], warnings: [] }) }), select = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<WishlistCoverOptions title="A novel" author="An Author" isbn={null} hasCover={false} disabled={false} onSelect={select} />);
    const choose = await screen.findByRole('button', { name: 'Use cover: A novel, Open Library, English' });
    expect(select).not.toHaveBeenCalled(); fireEvent.click(choose); expect(select).toHaveBeenCalledExactlyOnceWith(option.url);
    expect(screen.queryByRole('button', { name: /Use cover:/ })).toBeNull();
  });
  it('keeps existing covers until the user requests alternatives and handles partial provider failure', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ options: [option, { ...option, url: 'https://unsafe.example/picture' }], warnings: ['Google Books is temporarily unavailable.'] }) });
    vi.stubGlobal('fetch', fetcher);
    render(<WishlistCoverOptions title="A novel" author="An Author" isbn={null} hasCover disabled={false} onSelect={vi.fn()} />);
    expect(fetcher).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'Find cover options' }));
    await screen.findByText('Google Books is temporarily unavailable.'); expect(screen.getAllByRole('button', { name: /Use cover:/ })).toHaveLength(1);
  });
  it('allows saving without a cover when lookup fails and offers retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network unavailable')));
    render(<WishlistCoverOptions title="A novel" author="An Author" isbn={null} hasCover={false} disabled={false} onSelect={vi.fn()} />);
    await screen.findByText('Network unavailable'); expect((screen.getByRole('button', { name: 'Find cover options' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
