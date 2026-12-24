"use client";
import { useUndo } from '@/components/library/undo-provider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCacheOwner } from '@/lib/offline/owner';
import { cacheRevision, cacheShoppingData, getCachedShopping, invalidateShoppingCache, reconcileOfflineShoppingOwner } from '@/lib/offline/db';
import { allowedCoverURL, downloadCovers } from '@/lib/offline/covers';
import { prepareShoppingLaunch } from './device';
import { shoppingCoverStatus } from './offline';
import type { ShoppingItem, ShoppingSnapshot } from './model';
import type { WishlistInput } from '@/lib/wishlist/validation';
type State = { owner: string; snapshot: ShoppingSnapshot; cached: boolean; savedAt: string | null };
const coverKey = (item: ShoppingItem) => `${item.id}:${item.version}:${item.title}:${item.authorName}`;
export function useShopping() {
  const { offerUndo } = useUndo();
  const owner = useCacheOwner();
  const [state, setState] = useState<State | null>(null), [loading, setLoading] = useState(true), [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [covers, setCovers] = useState<Awaited<ReturnType<typeof shoppingCoverStatus>> | null>(null);
  const lifetime = useRef<AbortController | null>(null), sequence = useRef(0), locked = useRef(false);
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const denied = useRef(false);
  const knownCovers = useRef(new Map<string, string>());
  const load = useCallback(async (signal?: AbortSignal) => {
    const run = ++sequence.current, revision = cacheRevision();
    if (!owner || signal?.aborted) return null;
    setError('');
    try {
      if (!navigator.onLine) throw new Error('Offline');
      const response = await fetch('/api/shopping', { cache: 'no-store', signal });
      if (signal?.aborted || run !== sequence.current) return null;
      if (response.status === 401 || response.status === 403) { denied.current = true; void reconcileOfflineShoppingOwner(null).catch(() => {}); if (!signal?.aborted && run === sequence.current) { setState(null); setCovers(null); setError('Sign in again to view your shopping list.'); } return null; }
      const data: ShoppingSnapshot & { message?: string } = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not refresh shopping mode.');
      if (signal?.aborted || run !== sequence.current) return null;
      if (data.userId !== owner || !Array.isArray(data.items) || !Array.isArray(data.books)) throw new Error('The shopping response belongs to a different account or is incomplete.');
      const prior = await getCachedShopping(owner).catch(() => null);
      if (signal?.aborted || run !== sequence.current) return null;
      if (prior?.snapshot.userId === owner) for (const item of prior.snapshot.items) {
        if (item.coverUrl && allowedCoverURL(item.coverUrl) && !knownCovers.current.has(coverKey(item))) knownCovers.current.set(coverKey(item), item.coverUrl);
      }
      const snapshot = { ...data, items: data.items.map(item => ({ ...item, coverUrl: item.coverUrl ?? knownCovers.current.get(coverKey(item)) ?? null })) };
      let stored = false;
      try { stored = await cacheShoppingData(snapshot, owner, revision); } catch { /* Online browsing still works if storage is full or blocked. */ }
      if (signal?.aborted || run !== sequence.current) return null;
      setState({ owner, snapshot, cached: false, savedAt: stored ? new Date().toISOString() : null });
      const status = await shoppingCoverStatus(snapshot.items).catch(() => null);
      if (signal?.aborted || run !== sequence.current) return null;
      setCovers(status);
      return { snapshot, stored };
    } catch (cause) {
      if (signal?.aborted || run !== sequence.current) return null;
      if (denied.current) { setState(null); setError('Sign in again to view your shopping list.'); return null; }
      const saved = await getCachedShopping(owner).catch(() => null);
      if (signal?.aborted || run !== sequence.current) return null;
      if (saved) {
        setState({ owner, snapshot: saved.snapshot, savedAt: saved.savedAt, cached: true });
        const status = await shoppingCoverStatus(saved.snapshot.items).catch(() => null);
        if (!signal?.aborted && run === sequence.current) setCovers(status);
      } else {
        setState(previous => previous?.owner === owner ? { ...previous, cached: true, savedAt: null } : null);
        setError(navigator.onLine ? cause instanceof Error ? cause.message : 'Could not load shopping mode.' : 'No shopping list is saved on this device. Reconnect and open shopping mode first.');
      }
      return null;
    } finally { if (!signal?.aborted && run === sequence.current) setLoading(false); }
  }, [owner]);
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller;
    setState(null); setLoading(!!owner); setBusy(false); locked.current = false; setError(''); setMessage(''); setCovers(null); knownCovers.current.clear(); denied.current = false;
    setOnline(navigator.onLine);
    void load(controller.signal);
    const connected = () => { setOnline(true); setMessage(''); void load(controller.signal); };
    const disconnected = () => setOnline(false);
    window.addEventListener('online', connected); window.addEventListener('offline', disconnected);
    return () => { controller.abort(); sequence.current++; window.removeEventListener('online', connected); window.removeEventListener('offline', disconnected); };
  }, [load, owner]);
  const data = state?.owner === owner ? state : null;
  const rememberCover = (item: ShoppingItem, url: string | null) => {
    if (ownerRef.current !== owner || !url || !allowedCoverURL(url) || knownCovers.current.get(coverKey(item)) === url) return;
    knownCovers.current.set(coverKey(item), url);
    setState(previous => previous?.owner === owner ? { ...previous, snapshot: { ...previous.snapshot, items: previous.snapshot.items.map(row => row.id === item.id && row.version === item.version ? { ...row, coverUrl: url } : row) } } : previous);
  };
  const prepare = async () => {
    const signal = lifetime.current?.signal;
    if (!owner || !online || locked.current || signal?.aborted) return;
    locked.current = true; setBusy(true); setMessage('Refreshing the list before saving…');
    let savedText = false;
    try {
      const fresh = await load(signal);
      if (!fresh || !fresh.stored) throw new Error('The list could not be saved on this device. Check your connection and browser storage, then retry.');
      if (signal?.aborted) return;
      savedText = true;
      const canReopen = await prepareShoppingLaunch(owner).catch(() => false);
      if (signal?.aborted) return;
      await downloadCovers(fresh.snapshot.items.flatMap(item => item.coverUrl ? [item.coverUrl] : []), (done, total) => { if (!signal?.aborted) setMessage(`Saving cover images… ${done}/${total}`); });
      const status = await shoppingCoverStatus(fresh.snapshot.items);
      if (signal?.aborted) return;
      setCovers(status); setMessage(`Shopping list saved on this device. ${canReopen ? 'Ready to reopen offline.' : 'Offline reopening is not ready yet. Keep this page open; reload online after the app update, then save again.'} ${status.saved} of ${status.total} book covers available offline. Books without saved covers still have their titles and authors.`);
    } catch (cause) { if (!signal?.aborted) { setMessage(savedText ? 'Text list saved. Cover images could not all be prepared.' : ''); setError(cause instanceof Error ? cause.message : 'Could not prepare shopping mode.'); } }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false); } }
  };
  const buy = async (item: ShoppingItem, input: WishlistInput) => {
    const signal = lifetime.current?.signal;
    if (!owner || !online || data?.cached || !data || locked.current || signal?.aborted) return false;
    locked.current = true; setBusy(true); setError(''); setMessage('');
    try {
      const [kind, id] = item.id.split(':');
      const response = await fetch('/api/shopping', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-Undo': 'on' }, body: JSON.stringify({ target: { kind, id, version: item.version }, input }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'The purchase could not be saved.');
      if (typeof result.book?.id !== 'string') throw new Error('The purchase response could not be confirmed.');
      if (signal?.aborted) return false;
      if (result.book.undo) offerUndo(result.book.undo, 'Book marked purchased.');
      // A confirmed purchase is successful even if the following refresh fails.
      try { await invalidateShoppingCache(owner); } catch { /* Keep the visible list stale until refreshed. */ }
      if (signal?.aborted) return false;
      setState(previous => previous?.owner === owner ? { ...previous, cached: true, savedAt: null, snapshot: { ...previous.snapshot, items: previous.snapshot.items.filter(row => row.id !== item.id) } } : previous);
      const refreshed = await load(signal);
      if (signal?.aborted) return false;
      setMessage(refreshed ? 'Your copy was added to the library as Unread.' : 'Your copy was added as Unread. Refresh shopping mode before making another purchase.');
      return true;
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? `${cause.message} If the connection dropped, refresh the list before retrying; repeat confirmation will not add another copy.` : 'Could not confirm the purchase. Refresh the list before retrying.'); return false; }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false); } }
  };
  useEffect(() => { const refreshList = () => { void load(lifetime.current?.signal); }; window.addEventListener('tome-library-changed', refreshList); return () => window.removeEventListener('tome-library-changed', refreshList); }, [load]);
  return { owner, data, loading, online, busy, error, message, covers, rememberCover, prepare, buy, refresh: () => { setMessage(''); return load(lifetime.current?.signal); } };
}
