import { afterEach, describe, expect, it, vi } from 'vitest';
const enable = vi.hoisted(() => vi.fn().mockResolvedValue(true));
const enabled = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock('@/lib/offline/db', () => ({ enableOfflineShopping: enable, isOfflineShoppingEnabled: enabled, cacheRevision: () => 7 }));
import { prepareShoppingLaunch, shoppingLaunchReady } from '@/lib/shopping/device';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('offline launch readiness', () => {
  it('inspects existing readiness without registering a worker or enabling device access', async () => {
    const register = vi.fn(); enabled.mockResolvedValue(true); enable.mockClear();
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn().mockResolvedValue({ active: {} }), register } });
    vi.stubGlobal('caches', { match: vi.fn().mockResolvedValue({ ok: true }) });
    expect(await shoppingLaunchReady('owner')).toBe(true); expect(register).not.toHaveBeenCalled(); expect(enable).not.toHaveBeenCalled();
    enabled.mockResolvedValue(false); expect(await shoppingLaunchReady('other')).toBe(false);
  });
  it('does not claim readiness when cached offline assets contain failed responses', async () => {
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn().mockResolvedValue({ active: {} }) } });
    vi.stubGlobal('caches', { match: vi.fn().mockResolvedValue({ ok: false }) });
    expect(await shoppingLaunchReady('owner')).toBe(false); expect(await prepareShoppingLaunch('owner')).toBe(false);
  });
  it('recognizes revisioned precache entries before enabling the device copy', async () => {
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn().mockResolvedValue({ active: {} }) } });
    const match = vi.fn().mockResolvedValue({ ok: true }); vi.stubGlobal('caches', { match });
    expect(await prepareShoppingLaunch('owner')).toBe(true); expect(match).toHaveBeenCalledWith('/offline-shopping.html', { ignoreSearch: true }); expect(enable).toHaveBeenCalledWith('owner', 7);
  });
  it('registers the production worker when the router has not registered it', async () => {
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn().mockResolvedValue(undefined), register, ready: Promise.resolve({ active: {} }) } });
    vi.stubGlobal('caches', { match: vi.fn().mockResolvedValue({ ok: true }) });
    expect(await prepareShoppingLaunch('owner')).toBe(true); expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });
  it('does not promise offline reopening without all assets or an active worker', async () => {
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn().mockResolvedValue({ active: {} }) } });
    vi.stubGlobal('caches', { match: vi.fn().mockResolvedValue(undefined) }); expect(await prepareShoppingLaunch('owner')).toBe(false);
  });
});
