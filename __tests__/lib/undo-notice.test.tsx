import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ owner: 'one' as string | null, sync: vi.fn().mockResolvedValue(true), invalidate: vi.fn().mockResolvedValue(undefined), refresh: vi.fn() }));
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => mocks.owner }));
vi.mock('@/lib/hooks/useOfflineLibrary', () => ({ useOfflineLibrary: () => ({ syncAndCache: mocks.sync }) }));
vi.mock('@/lib/offline/db', () => ({ invalidateShoppingCache: mocks.invalidate }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
import { UndoProvider, useUndo } from '@/components/library/undo-provider';
function Offer() { const { offerUndo } = useUndo(); return <button onClick={() => offerUndo({ token: '11111111-1111-4111-8111-111111111111', expiresAt: '2099-01-01T00:00:00Z' }, 'Book removed.')}>Remove a test book</button>; }
beforeEach(() => { mocks.owner = 'one'; vi.clearAllMocks(); }); afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('short-lived undo notice', () => {
  it('offers Undo after an action, keeps errors reviewable, and refreshes the app only after confirmed recovery', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'A newer edit exists.' }) }).mockResolvedValue({ ok: true, json: async () => ({ undone: true }) }); vi.stubGlobal('fetch', fetcher);
    render(<UndoProvider><Offer /></UndoProvider>); fireEvent.click(screen.getByText('Remove a test book')); fireEvent.click(screen.getByRole('button', { name: 'Undo' })); await screen.findByText('A newer edit exists.'); expect(screen.getByText('Book removed.')).toBeDefined(); expect(mocks.refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' })); await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()); expect(mocks.refresh).toHaveBeenCalledOnce(); expect(JSON.parse(fetcher.mock.calls[1][1].body).action).toBe('undo');
  });
  it('hides another account’s notice immediately', () => {
    const { rerender } = render(<UndoProvider><Offer /></UndoProvider>); fireEvent.click(screen.getByText('Remove a test book')); mocks.owner = 'two'; rerender(<UndoProvider><Offer /></UndoProvider>); expect(screen.queryByText('Book removed.')).toBeNull();
  });
});
