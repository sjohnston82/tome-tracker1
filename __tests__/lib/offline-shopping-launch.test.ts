// @vitest-environment node
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { cacheShoppingData, clearCache, cacheRevision, enableOfflineShopping, isOfflineShoppingEnabled, reconcileOfflineShoppingOwner } from '@/lib/offline/db';
import { readDeviceCopy, forgetDeviceCopy, matches } from '@/public/offline-shopping.js';
const snapshot = (userId: string) => ({ userId, syncedAt: '2026-12-20T12:00:00Z', items: [], books: [] });
beforeEach(clearCache);
describe('standalone saved shopping privacy', () => {
  it('never exposes an automatically cached snapshot before an explicit save', async () => {
    await reconcileOfflineShoppingOwner('a'); await cacheShoppingData(snapshot('a'), 'a');
    expect(await isOfflineShoppingEnabled('a')).toBe(false);
    expect(await readDeviceCopy()).toBeNull(); expect(await enableOfflineShopping('a')).toBe(true);
    expect(await isOfflineShoppingEnabled('a')).toBe(true); expect(await isOfflineShoppingEnabled('b')).toBe(false);
    expect(await readDeviceCopy()).toMatchObject({ snapshot: { userId: 'a' } });
  });
  it('cannot enable an old account after a switch or cache clear', async () => {
    await reconcileOfflineShoppingOwner('a'); await cacheShoppingData(snapshot('a'), 'a'); await enableOfflineShopping('a');
    await reconcileOfflineShoppingOwner('b'); expect(await readDeviceCopy()).toBeNull(); expect(await enableOfflineShopping('a')).toBe(false);
    expect(await isOfflineShoppingEnabled('a')).toBe(false);
    const revision = cacheRevision(); await clearCache(); expect(await enableOfflineShopping('a', revision)).toBe(false);
  });
  it('removes device access on signout and ignores a mismatched or corrupt snapshot', async () => {
    await reconcileOfflineShoppingOwner('a'); await cacheShoppingData(snapshot('a'), 'a'); await enableOfflineShopping('a');
    const db = await openDB('tome-tracker', 1); await db.put('metadata', { key: 'shopping:a', value: JSON.stringify(snapshot('b')), updatedAt: new Date().toISOString() });
    expect(await readDeviceCopy()).toBeNull();
    expect(await isOfflineShoppingEnabled('a')).toBe(false);
    await cacheShoppingData(snapshot('a'), 'a'); await reconcileOfflineShoppingOwner(null); expect(await readDeviceCopy()).toBeNull(); db.close();
  });
  it('does not create a broken database when removing a copy before the first save', async () => {
    const factory = new IDBFactory(); await expect(forgetDeviceCopy(factory)).rejects.toBeDefined(); expect(await factory.databases()).toEqual([]);
  });
  it('allows removing the saved device copy without touching other accounts', async () => {
    await reconcileOfflineShoppingOwner('a'); await cacheShoppingData(snapshot('a'), 'a'); await cacheShoppingData(snapshot('b'), 'b'); await enableOfflineShopping('a');
    await forgetDeviceCopy(); expect(await readDeviceCopy()).toBeNull();
    const db = await openDB('tome-tracker', 1); expect(await db.get('metadata', 'shopping:b')).toBeDefined(); db.close();
  });
  it('finds contained works, series names and printed ISBNs without a network request', () => {
    expect(matches({ title: 'Omnibus', authorName: 'A Writer', includedTitles: ['Small Story'], isbn10: '0451187849' }, 'small story')).toBe(true);
    expect(matches({ title: 'Book', series: [{ name: 'A Series' }] }, 'a series')).toBe(true);
    expect(matches({ title: 'Book', isbn10: '0451187849' }, '0-451-18784-9')).toBe(true);
    expect(matches({ title: 'Book' }, 'other')).toBe(false);
  });
});
