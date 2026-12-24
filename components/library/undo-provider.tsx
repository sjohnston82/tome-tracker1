'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useCacheOwner } from '@/lib/offline/owner';
import { useOfflineLibrary } from '@/lib/hooks/useOfflineLibrary';
import { invalidateShoppingCache } from '@/lib/offline/db';
type Receipt = { token: string; expiresAt: string };
const Context = createContext({ offerUndo: (_receipt: Receipt | undefined, _label: string) => {} });
export const useUndo = () => useContext(Context);
export function UndoProvider({ children }: { children: ReactNode }) {
  const owner = useCacheOwner(), router = useRouter();
  const currentOwner = useRef(owner); currentOwner.current = owner;
  const { syncAndCache } = useOfflineLibrary();
  const [notice, setNotice] = useState<{ owner: string; receipt: Receipt; label: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { setNotice(null); setBusy(false); setError(''); }, [owner]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 60_000); return () => clearTimeout(timer); }, [notice]);
  const visible = notice?.owner === owner ? notice : null;
  return <Context.Provider value={{ offerUndo: (receipt, label) => {
    if (!owner) return;
    if (receipt) { setNotice({ owner, receipt, label }); setError(''); }
    window.dispatchEvent(new Event('tome-library-changed'));
    void syncAndCache().catch(() => {}); void invalidateShoppingCache(owner).catch(() => {});
  } }}>{children}{visible && <aside className="undo-notice" aria-label="Recent library action"><p role="status">{visible.label}</p>{error && <p role="alert">{error}</p>}<div className="flex gap-4"><button type="button" disabled={busy} className="font-semibold underline" onClick={async () => {
    if (busy) return; const account = owner; setBusy(true); setError('');
    try {
      const response = await fetch('/api/library/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'undo', token: visible.receipt.token }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Undo could not be completed.');
      if (currentOwner.current !== account) return;
      setNotice(null); window.dispatchEvent(new Event('tome-library-changed')); router.refresh();
      void syncAndCache().catch(() => {}); if (account) void invalidateShoppingCache(account).catch(() => {});
    } catch (cause) { if (currentOwner.current === account) setError(cause instanceof Error ? cause.message : 'Undo failed.'); }
    finally { if (currentOwner.current === account) setBusy(false); }
  }}>{busy ? 'Undoing…' : 'Undo'}</button><button type="button" disabled={busy} onClick={() => setNotice(null)}>Dismiss</button></div></aside>}</Context.Provider>;
}
