import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ owner: 'owner' as string | null, cached: vi.fn(), cache: vi.fn(), invalidate: vi.fn(), status: vi.fn(), download: vi.fn() }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => mocks.owner }));
vi.mock('@/lib/offline/db', () => ({ cacheRevision: () => 0, cacheShoppingData: mocks.cache, getCachedShopping: mocks.cached, invalidateShoppingCache: mocks.invalidate, reconcileOfflineShoppingOwner: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/lib/offline/covers', () => ({ downloadCovers: mocks.download, allowedCoverURL: () => true }));
vi.mock('@/lib/shopping/device', () => ({ prepareShoppingLaunch: vi.fn().mockResolvedValue(true) }));
vi.mock('@/lib/shopping/offline', () => ({ shoppingCoverStatus: mocks.status }));
import { useShopping } from '@/lib/shopping/use-shopping';
import type { ShoppingSnapshot } from '@/lib/shopping/model';
const item = { id: 'work:missing', version: 'a'.repeat(64), workId: 'missing', wishlist: null, title: 'Wanted', authorName: 'A Writer', isbn13: null, coverUrl: null, publicationYear: 2000, note: '', series: [], needsReview: false, ownedBookId: null };
const snapshot: ShoppingSnapshot = { userId: 'owner', syncedAt: '2026-12-18T12:00:00Z', items: [item], books: [] };
const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data });
beforeEach(() => { vi.resetAllMocks(); mocks.owner = 'owner'; mocks.cache.mockResolvedValue(true); mocks.cached.mockResolvedValue(null); mocks.status.mockResolvedValue({ total: 1, saved: 0, noCover: 1, available: true }); mocks.download.mockResolvedValue({ downloaded: 0, failed: 0, unsupported: 0 }); vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('shopping state isolation and recovery', () => {
  it('loads and saves only the verified owner snapshot', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(snapshot)));
    const { result } = renderHook(useShopping); await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data?.snapshot.items).toHaveLength(1); expect(result.current.data?.cached).toBe(false); expect(mocks.cache.mock.calls[0][1]).toBe('owner');
  });
  it('retains saved reference artwork only for the same unchanged item and owner', async () => {
    const coverUrl = 'https://covers.openlibrary.org/b/id/123-M.jpg';
    mocks.cached.mockResolvedValue({ snapshot: { ...snapshot, items: [{ ...item, coverUrl }] }, savedAt: snapshot.syncedAt });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(snapshot)));
    const { result } = renderHook(useShopping); await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data?.snapshot.items[0].coverUrl).toBe(coverUrl);
  });
  it('uses a saved snapshot offline without attempting a write or fetch', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); mocks.cached.mockResolvedValue({ snapshot, savedAt: snapshot.syncedAt });
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); const { result } = renderHook(useShopping);
    await waitFor(() => expect(result.current.data?.cached).toBe(true));
    await act(async () => { expect(await result.current.buy(item, item)).toBe(false); }); expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not fall back to private cached data after authentication is rejected', async () => {
    mocks.cached.mockResolvedValue({ snapshot, savedAt: snapshot.syncedAt }); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({}, 401)));
    const { result } = renderHook(useShopping); await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBeNull(); expect(mocks.cached).not.toHaveBeenCalled(); expect(result.current.error).toMatch(/Sign in again/);
  });
  it('discards late account responses and cached cover counts', async () => {
    let finish!: (data: ReturnType<typeof response>) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(response({ ...snapshot, userId: 'other', items: [] }));
    vi.stubGlobal('fetch', fetcher); const { result, rerender } = renderHook(useShopping);
    mocks.owner = 'other'; rerender(); await waitFor(() => expect(result.current.data?.owner).toBe('other'));
    await act(async () => { finish(response(snapshot)); }); expect(result.current.data?.snapshot.items).toEqual([]); expect(mocks.cache.mock.calls.every(([, owner]) => owner === 'other')).toBe(true);
  });
  it('keeps a confirmed purchase successful even when the refresh fails', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response(snapshot)).mockResolvedValueOnce(response({ book: { id: 'new-copy' } })).mockRejectedValueOnce(new Error('Refresh failed'));
    vi.stubGlobal('fetch', fetcher); const { result } = renderHook(useShopping); await waitFor(() => expect(result.current.data).not.toBeNull());
    await act(async () => { expect(await result.current.buy(item, item)).toBe(true); });
    expect(mocks.invalidate).toHaveBeenCalledWith('owner'); expect(result.current.message).toMatch(/added as Unread/); expect(result.current.data?.cached).toBe(true); expect(result.current.data?.snapshot.items).toEqual([]);
  });
  it('retains wanted items and exposes a useful conflict when a purchase is rejected', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response(snapshot)).mockResolvedValueOnce(response({ message: 'Already on your shelves' }, 409));
    vi.stubGlobal('fetch', fetcher); const { result } = renderHook(useShopping); await waitFor(() => expect(result.current.data).not.toBeNull());
    await act(async () => { expect(await result.current.buy(item, item)).toBe(false); }); expect(result.current.data?.snapshot.items).toHaveLength(1); expect(result.current.error).toMatch(/Already on your shelves/);
  });
  it('does not claim offline readiness when browser storage rejects the snapshot', async () => {
    mocks.cache.mockResolvedValue(false); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(snapshot)));
    const { result } = renderHook(useShopping); await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.prepare(); }); expect(result.current.data?.savedAt).toBeNull(); expect(mocks.download).not.toHaveBeenCalled(); expect(result.current.error).toMatch(/could not be saved/);
  });
  it('reads no cache or network data without a signed-in owner', async () => {
    mocks.owner = null; const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); renderHook(useShopping);
    expect(fetcher).not.toHaveBeenCalled(); expect(mocks.cached).not.toHaveBeenCalled();
  });
});
