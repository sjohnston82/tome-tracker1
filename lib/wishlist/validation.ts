import { z } from 'zod';
import { normalizeToIsbn13 } from '@/lib/books/isbn';
import { formatAuthorName } from '@/lib/books/author-sort';
import { allowedCoverURL } from '@/lib/metadata/offline-cover-url';

export const wishlistInput = z.object({
  title: z.string().trim().min(1).max(500),
  authorName: z.string().trim().min(1).max(500),
  isbn13: z.string().trim().max(32).nullish().transform(value => value || null).refine(value => value === null || normalizeToIsbn13(value) !== null, 'Enter a valid ISBN').transform(value => value ? normalizeToIsbn13(value) : null),
  coverUrl: z.string().max(2000).nullish().transform(value => value || null).refine(value => value === null || allowedCoverURL(value), 'Choose an Open Library or Google Books cover'),
  publicationYear: z.number().int().min(-10000).max(10000).nullable().default(null),
  note: z.string().trim().max(2000).default(''),
});
export const wishlistEdit = wishlistInput.extend({ version: z.number().int().nonnegative() });
const key = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const wishlistIdentity = (title: string, author: string) => JSON.stringify([key(title), key(formatAuthorName(author))]);
export type WishlistInput = z.infer<typeof wishlistInput>;
export type WishlistItem = WishlistInput & { id: string; identity: string; version: number; createdAt: string; updatedAt: string; ownedBookId: string | null };
