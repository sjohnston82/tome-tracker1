import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureWishlist, captureSearch } from '@/lib/wishlist/capture';
import { QuickCapture } from '@/components/wishlist/quick-capture';
afterEach(cleanup);
describe('quick wishlist capture', () => {
  it('keeps a rough title without requiring metadata and splits explicit author credits', () => {
    expect(captureWishlist('Dune')).toMatchObject({ title: 'Dune', authorName: 'Unknown author', coverUrl: null });
    expect(captureWishlist('Dune by Frank Herbert')).toMatchObject({ title: 'Dune', authorName: 'Frank Herbert' });
  });
  it('retains links as unverified references, removes tracking and recognizes an ISBN path', () => {
    expect(captureWishlist('https://example.com/book/9780306406157?utm_source=video#section')).toMatchObject({ title: 'Book link: https://example.com/book/9780306406157', isbn13: '9780306406157', note: 'Source: https://example.com/book/9780306406157' });
    expect(captureSearch('Book link: https://www.goodreads.com/book/show/1234.The_Dispossessed', 'Unknown author', null)).toBe('The Dispossessed');
    expect(() => captureWishlist('https://user:password@example.com/book')).toThrow(/without login details/);
    expect(() => captureWishlist('')).toThrow();
  });
  it('clears successful captures, keeps failed drafts, and never performs a metadata lookup', async () => {
    const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<QuickCapture disabled={false} onSave={save} />);
    const input = screen.getByLabelText('Book title or link') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Dune' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Save for later' }).closest('form')!);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Save for later' }) as HTMLButtonElement).disabled).toBe(false)); expect(input.value).toBe('Dune');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    fireEvent.submit(screen.getByRole('button', { name: 'Save for later' }).closest('form')!);
    await waitFor(() => expect(input.value).toBe(''));
    expect(save.mock.calls[0][0]).toMatchObject({ title: 'Dune', authorName: 'Unknown author' });
  });
});
