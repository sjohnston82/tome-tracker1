import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { useOnlineStatus } from '@/lib/hooks/useOnlineStatus';
import { OfflineBanner } from '@/components/offline/offline-banner';
import { OfflineGuard } from '@/components/offline/offline-guard';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe('shared connection status preserves offline behavior', () => {
  it('keeps server output online even when the browser will start offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(renderToString(<OfflineBanner />)).toBe('');
    expect(renderToString(<OfflineGuard action="save"><span>Online content</span></OfflineGuard>)).toContain('Online content');
  });
  it('reads initial connectivity, follows browser events and removes subscriptions', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const remove = vi.spyOn(window, 'removeEventListener');
    const hook = renderHook(useOnlineStatus);
    expect(hook.result.current).toBe(false);
    act(() => window.dispatchEvent(new Event('online'))); expect(hook.result.current).toBe(true);
    act(() => window.dispatchEvent(new Event('offline'))); expect(hook.result.current).toBe(false);
    hook.unmount(); expect(remove).toHaveBeenCalledWith('online', expect.any(Function)); expect(remove).toHaveBeenCalledWith('offline', expect.any(Function));
  });
  it('preserves the guard fallback and banner when offline and restores content on reconnect', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<><OfflineBanner /><OfflineGuard action="save" fallback={<p>Saved shopping</p>}><p>Editable book</p></OfflineGuard></>);
    expect(screen.getByText("You're offline.")).toBeDefined(); expect(screen.getByText('Saved shopping')).toBeDefined(); expect(screen.queryByText('Editable book')).toBeNull();
    act(() => window.dispatchEvent(new Event('online'))); expect(screen.getByText('Editable book')).toBeDefined(); expect(screen.queryByText('Saved shopping')).toBeNull();
  });
});
