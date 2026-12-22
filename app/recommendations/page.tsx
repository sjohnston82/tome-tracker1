"use client";
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { BookCover } from '@/components/library/book-cover';
import { Button } from '@/components/ui/button';
import { useCacheOwner } from '@/lib/offline/owner';
import type { Recommendation } from '@/lib/recommendations/model';
type Result = { suggestions: Recommendation[]; warning: string | null; hasLibrary: boolean };
export default function RecommendationsPage() {
  const owner = useCacheOwner();
  const [state, setState] = useState<{ owner: string; data: Result } | null>(null);
  const [loading, setLoading] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [saving, setSaving] = useState(''), [added, setAdded] = useState<Set<string>>(new Set()), [online, setOnline] = useState(true), [revision, setRevision] = useState(0);
  const lifetime = useRef<AbortController | null>(null), locked = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller; locked.current = false;
    setState(null); setAdded(new Set()); setError(''); setMessage(''); setSaving(''); setOnline(navigator.onLine); setLoading(!!owner);
    const connection = () => setOnline(navigator.onLine);
    window.addEventListener('online', connection); window.addEventListener('offline', connection);
    if (owner) void (async () => {
      try {
        if (!navigator.onLine) throw new Error('Connect to the internet to find book suggestions. Your saved shopping list is still available.');
        const response = await fetch('/api/recommendations', { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(response.status === 401 ? 'Sign in again to see suggestions.' : data.message || 'Could not load suggestions.');
        if (!Array.isArray(data.suggestions)) throw new Error('The suggestions response was incomplete.');
        if (!controller.signal.aborted) setState({ owner, data });
      } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load suggestions.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => { controller.abort(); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); };
  }, [owner, revision]);
  const result = state?.owner === owner ? state.data : null;
  async function save(item: Recommendation) {
    const signal = lifetime.current?.signal;
    if (!owner || !online || locked.current || signal?.aborted) return;
    locked.current = true; setSaving(item.id); setError(''); setMessage('');
    try {
      const { title, authorName, isbn13, coverUrl, publicationYear } = item;
      const response = await fetch('/api/wishlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ title, authorName, isbn13, coverUrl, publicationYear, note: '' }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Could not add to wishlist.');
      if (!data.item?.id) throw new Error('Could not confirm the save. Retry safely or check your wishlist.');
      if (!signal?.aborted) { setAdded(previous => new Set(previous).add(item.id)); setMessage(data.added === false ? 'Already on your wishlist. Existing notes and details were kept.' : `${item.title} added to your wishlist. Open shopping mode and save it before heading out.`); }
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Could not save.'); }
    finally { if (!signal?.aborted) { locked.current = false; setSaving(''); } }
  }
  return <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6 space-y-6"><header className="page-heading"><p className="page-kicker">The next good read</p><h1>Find your next book</h1><p className="page-subtitle">A few ideas from your series and authors on your shelves. Reading a book does not mean you liked it; these are starting points to explore.</p><div className="flex flex-wrap gap-5 mt-4"><Link href="/wishlist" className="underline">Your wishlist</Link><Link href="/shopping" className="underline">Shopping mode</Link></div></header>
    {!owner ? <p><Link href="/login?redirect=%2Frecommendations" className="underline">Sign in for personal suggestions.</Link></p> : <>
      {error && <p role="alert">{error}</p>}{message && <p role="status" className="shopping-readiness">{message}</p>}
      {result?.warning && <p role="status">{result.warning}</p>}
      <Button variant="secondary" disabled={!online || loading || !!saving} onClick={() => setRevision(value => value + 1)}>Refresh suggestions</Button>
      {loading && <p role="status">Finding a few books for you…</p>}
      {result && !result.suggestions.length && <p>{result.hasLibrary ? 'No new matches right now. Try adding more authors to your library, or search for a book in your wishlist.' : 'Add books to your library to get personal suggestions. You can also search for books directly in your wishlist.'}</p>}
      {result && <ul className="shopping-grid">{result.suggestions.map(item => <li className="shopping-card" key={item.id}><BookCover url={item.coverUrl} title={item.title} shelf /><div className="space-y-2 min-w-0"><h2 className="text-lg">{item.title}</h2><p>{item.authorName}</p><p className="shopping-note">{item.reason}</p><p className="text-xs text-gray-500">{item.source === 'catalog' ? 'Your series catalog' : 'Open Library'}{item.publicationYear ? ` · ${item.publicationYear}` : ' · Publication year unknown'}</p>{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline">Book details</a>}<p className="text-xs text-gray-500">Check the edition before buying.</p><Button size="sm" disabled={!online || !!saving || added.has(item.id)} onClick={() => void save(item)}>{added.has(item.id) ? 'On your wishlist' : saving === item.id ? 'Adding…' : 'Add to wishlist'}</Button></div></li>)}</ul>}
    </>}
  </div>;
}
