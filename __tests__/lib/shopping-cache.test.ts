// @vitest-environment node
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { cacheShoppingData, getCachedShopping, invalidateShoppingCache, clearCache, cacheRevision } from '@/lib/offline/db';
import type { ShoppingSnapshot } from '@/lib/shopping/model';
const snapshot = (userId: string): ShoppingSnapshot => ({ userId, syncedAt: '2026-12-18T12:00:00Z', items: [], books: [] });
beforeEach(clearCache);
describe('shopping cache privacy', () => {
  it('keeps separate account snapshots and never reads one without a verified owner', async () => {
    await cacheShoppingData(snapshot('a'), 'a'); await cacheShoppingData(snapshot('b'), 'b');
    expect((await getCachedShopping('a'))?.snapshot.userId).toBe('a'); expect((await getCachedShopping('b'))?.snapshot.userId).toBe('b'); expect(await getCachedShopping(null)).toBeNull(); expect(await getCachedShopping('unknown')).toBeNull();
    expect(await cacheShoppingData(snapshot('b'), 'a')).toBe(false);
  });
  it('ignores a corrupt saved snapshot instead of rendering broken private state', async () => {
    await cacheShoppingData(snapshot('a'), 'a');
    const db = await openDB('tome-tracker', 1);
    await db.put('metadata', { key: 'shopping:a', value: JSON.stringify({ userId: 'a', items: [], books: [] }), updatedAt: new Date().toISOString() });
    expect(await getCachedShopping('a')).toBeNull(); db.close();
  });
  it('does not refill a cleared cache from an old request and can invalidate only one account', async () => {
    const revision = cacheRevision(); await clearCache(); expect(await cacheShoppingData(snapshot('a'), 'a', revision)).toBe(false);
    await cacheShoppingData(snapshot('a'), 'a'); await cacheShoppingData(snapshot('b'), 'b'); await invalidateShoppingCache('a');
    expect(await getCachedShopping('a')).toBeNull(); expect(await getCachedShopping('b')).not.toBeNull(); await clearCache(); expect(await getCachedShopping('b')).toBeNull();
  });
});
