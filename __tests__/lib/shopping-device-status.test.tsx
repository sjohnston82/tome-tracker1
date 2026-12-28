import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
const ready = vi.hoisted(() => vi.fn());
vi.mock('@/lib/shopping/device', () => ({ shoppingLaunchReady: ready }));
import { ShoppingDeviceStatus } from '@/components/shopping/device-status';
afterEach(() => { cleanup(); vi.resetAllMocks(); });
describe('persistent shopping readiness', () => {
  it('shows a saved device copy as ready and warns when ownership is older than a day', async () => {
    ready.mockResolvedValue(true);
    render(<ShoppingDeviceStatus owner="a" syncedAt="2020-01-01T12:00:00Z" savedAt="2020-01-01T12:00:00Z" busy={false} />);
    await screen.findByText('Ready to reopen offline'); expect(screen.getByText(/more than a day old/)).toBeDefined();
  });
  it('never promises readiness after a storage failure even if an older device copy exists', async () => {
    ready.mockResolvedValue(true);
    render(<ShoppingDeviceStatus owner="a" syncedAt={new Date().toISOString()} savedAt={null} busy={false} />);
    await screen.findByText('Offline reopening needs preparation'); expect(screen.queryByText(/more than a day old/)).toBeNull();
  });
  it('discards a late readiness response from the previous account', async () => {
    let finish!: (value: boolean) => void;
    ready.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(false);
    const props = { syncedAt: new Date().toISOString(), savedAt: new Date().toISOString(), busy: false };
    const { rerender } = render(<ShoppingDeviceStatus {...props} owner="a" />);
    rerender(<ShoppingDeviceStatus {...props} owner="b" />);
    await screen.findByText('Offline reopening needs preparation'); finish(true);
    await waitFor(() => expect(screen.queryByText('Ready to reopen offline')).toBeNull());
  });
});
