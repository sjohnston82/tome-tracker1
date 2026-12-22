import { afterEach, describe, expect, it, vi } from 'vitest';
import { shoppingCoverStatus } from '@/lib/shopping/offline';
import { coverImageUrl } from '@/lib/books/cover-image';
import { coverCacheKey } from '@/lib/offline/covers';
import type { ShoppingItem } from '@/lib/shopping/model';
afterEach(() => vi.unstubAllGlobals());
const item = (id: string, coverUrl: string | null): ShoppingItem => ({ id, version: '', title: id, authorName: 'Author', isbn13: null, publicationYear: null, note: '', workId: null, wishlist: null, series: [], needsReview: false, ownedBookId: null, coverUrl });
describe('offline cover readiness', () => {
  it('counts books with real cached image variants rather than merely counting URLs', async () => {
    const url = 'https://covers.openlibrary.org/b/id/123-M.jpg';
    const saved = coverCacheKey(coverImageUrl(url, true));
    vi.stubGlobal('caches', { open: vi.fn().mockResolvedValue({ match: async (key: string) => key === saved ? { ok: true } : undefined }) });
    expect(await shoppingCoverStatus([item('one', url), item('two', 'https://covers.openlibrary.org/b/id/456-M.jpg'), item('none', null)])).toEqual({ total: 3, saved: 1, noCover: 1, available: true });
  });
  it('reports unsupported image storage without claiming that pictures are saved', async () => {
    vi.stubGlobal('caches', undefined);
    expect(await shoppingCoverStatus([item('one', 'https://covers.openlibrary.org/b/id/123-M.jpg')])).toMatchObject({ saved: 0, available: false, total: 1 });
  });
});
