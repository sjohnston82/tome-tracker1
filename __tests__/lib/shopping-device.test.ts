import { afterEach, describe, expect, it, vi } from 'vitest';
const enable = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock('@/lib/offline/db', () => ({ enableOfflineShopping: enable, cacheRevision: () => 7 }));
import { prepareShoppingLaunch } from '@/lib/shopping/device';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('offline launch readiness', () => {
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
