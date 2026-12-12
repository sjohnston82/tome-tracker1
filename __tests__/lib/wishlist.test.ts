import { describe, expect, it } from 'vitest';
import { wishlistIdentity, wishlistInput } from '@/lib/wishlist/validation';
describe('wishlist input and matching', () => {
  it('recognizes punctuation, case, and surname-first author variations', () => {
    expect(wishlistIdentity('Lord Foul’s Bane', 'Stephen R. Donaldson')).toBe(wishlistIdentity("LORD FOUL'S BANE", 'Donaldson, Stephen R.'));
    expect(wishlistIdentity('Book 1', 'An Author')).not.toBe(wishlistIdentity('Book 2', 'An Author'));
  });
  it('normalizes valid ISBN10 input and keeps unknown ISBNs nullable', () => {
    const base = { title: 'We the Living', authorName: 'Ayn Rand' };
    expect(wishlistInput.parse({ ...base, isbn13: '0-451-18784-9' }).isbn13).toBe('9780451187840');
    expect(wishlistInput.parse(base).isbn13).toBeNull();
    expect(wishlistInput.safeParse({ ...base, isbn13: 'not-an-isbn' }).success).toBe(false);
  });
  it('rejects executable/private image URLs, oversized notes, and empty titles', () => {
    const base = { title: 'A book', authorName: 'An Author' };
    for (const coverUrl of ['javascript:alert(1)', 'https://localhost/secret', 'https://evil.example/cover.jpg']) expect(wishlistInput.safeParse({ ...base, coverUrl }).success).toBe(false);
    expect(wishlistInput.safeParse({ ...base, note: 'a'.repeat(2001) }).success).toBe(false);
    expect(wishlistInput.safeParse({ ...base, title: ' ' }).success).toBe(false);
  });
});
