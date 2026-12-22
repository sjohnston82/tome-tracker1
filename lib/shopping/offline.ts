import { OFFLINE_COVERS, coverCacheKey } from '@/lib/offline/covers';
import { coverImageUrl } from '@/lib/books/cover-image';
import type { ShoppingItem } from './model';
export async function shoppingCoverStatus(items: ShoppingItem[]) {
  const total = items.length, withCover = items.filter(item => !!item.coverUrl);
  if (typeof caches === 'undefined') return { total, saved: 0, noCover: total - withCover.length, available: false };
  const cache = await caches.open(OFFLINE_COVERS);
  const found = await Promise.all(withCover.map(async item => {
    const variants = await Promise.all([true, false].map(small => cache.match(coverCacheKey(coverImageUrl(item.coverUrl!, small)))));
    return variants.some(response => response?.ok);
  }));
  return { total, saved: found.filter(Boolean).length, noCover: total - withCover.length, available: true };
}
