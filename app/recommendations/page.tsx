"use client";
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { GENRES, DEFAULT_GENRES, MIN_RATING, MIN_RATINGS, type GenreId } from '@/lib/recommendations/genres';
import { ReferenceCover } from '@/components/series/reference-cover';
import { BookCover } from '@/components/library/book-cover';
import { Button } from '@/components/ui/button';
import { useCacheOwner } from '@/lib/offline/owner';
import { OwnedRecommendations } from '@/components/library/owned-recommendations';
import type { Recommendation } from '@/lib/recommendations/model';
type Result = { suggestions: Recommendation[]; warning: string | null; hasLibrary: boolean; missingGenres?: string[] };
export default function RecommendationsPage() {
  const owner = useCacheOwner();
  const [mode, setMode] = useState<'discover' | 'owned'>('discover');
  const [state, setState] = useState<{ owner: string; data: Result } | null>(null);
  const [loading, setLoading] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [saving, setSaving] = useState(''), [added, setAdded] = useState<Set<string>>(new Set()), [online, setOnline] = useState(true), [revision, setRevision] = useState(0);
  const [genres, setGenres] = useState<GenreId[]>([...DEFAULT_GENRES]), [applied, setApplied] = useState<GenreId[]>([...DEFAULT_GENRES]);
  const genreKey = applied.join(',');
  const lifetime = useRef<AbortController | null>(null), locked = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller; locked.current = false;
    setState(null); setAdded(new Set()); setError(''); setMessage(''); setSaving(''); setOnline(navigator.onLine); setLoading(!!owner);
    const connection = () => setOnline(navigator.onLine);
    window.addEventListener('online', connection); window.addEventListener('offline', connection);
    if (owner && mode === 'discover') void (async () => {
      try {
        if (!navigator.onLine) throw new Error('Connect to the internet to find book suggestions. Your saved shopping list is still available.');
        const response = await fetch(`/api/recommendations?${new URLSearchParams(applied.map(id => ['genre', id]))}`, { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(response.status === 401 ? 'Sign in again to see suggestions.' : data.message || 'Could not load suggestions.');
        if (data.userId !== owner) throw new Error('The suggestions response belongs to a different account. Refresh and sign in again.');
        if (!Array.isArray(data.suggestions)) throw new Error('The suggestions response was incomplete.');
        if (!controller.signal.aborted) setState({ owner, data });
      } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load suggestions.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    if (mode === 'owned') setLoading(false);
    return () => { controller.abort(); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); };
  }, [owner, revision, genreKey, mode]);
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
  return <div className="max-w-6xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-6"><header className="page-heading"><p className="page-kicker">The next good read</p><h1>Find your next book</h1><p className="page-subtitle">Highly rated discoveries across your chosen genres, plus the first missing books in a few of your series. Browse a short book summary, then save anything that catches your eye.</p><div className="flex flex-wrap gap-5 mt-4"><Link href="/wishlist" className="underline">Your wishlist</Link><Link href="/shopping" className="underline">Shopping mode</Link></div></header>
    <div role="group" aria-label="Recommendation source" className="flex flex-wrap gap-2"><Button variant={mode === 'discover' ? 'primary' : 'secondary'} aria-pressed={mode === 'discover'} onClick={() => setMode('discover')}>Discover books</Button><Button variant={mode === 'owned' ? 'primary' : 'secondary'} aria-pressed={mode === 'owned'} onClick={() => setMode('owned')}>Read what I own</Button></div>
    {!owner ? <p><Link href="/login?redirect=%2Frecommendations" className="underline">Sign in for personal suggestions.</Link></p> : mode === 'owned' ? <OwnedRecommendations key={owner} /> : <>
      {error && <p role="alert">{error}</p>}{message && <p role="status" className="shopping-readiness">{message}</p>}
      {result?.warning && <p role="status">{result.warning}</p>}
      <fieldset className="shopping-readiness"><legend className="font-semibold px-2">Genres to explore</legend><p className="text-sm">Choose one to four genres. Discovery picks need at least {MIN_RATING}/5 from {MIN_RATINGS} Open Library readers. Refresh for another random mix; small pools may repeat.</p><div className="flex flex-wrap gap-x-6 gap-y-3">{GENRES.map(genre => <label className="inline-flex gap-2 items-center text-sm" key={genre.id}><input type="checkbox" checked={genres.includes(genre.id)} disabled={!!saving || loading || (!genres.includes(genre.id) && genres.length >= 4)} onChange={event => setGenres(previous => event.target.checked ? [...previous, genre.id] : previous.filter(id => id !== genre.id))} />{genre.name}</label>)}</div>
        <Button variant="secondary" disabled={!online || loading || !!saving || !genres.length} onClick={() => { setApplied([...genres]); setRevision(value => value + 1); }}>Refresh suggestions</Button>
      </fieldset>
      {loading && <p role="status">Finding a few books for you…</p>}
      {result?.missingGenres && result.missingGenres.length > 0 && <p className="text-sm text-gray-500">No eligible new picks for {result.missingGenres.join(', ')} this time. The rating and ownership checks stay in place; try other genres or refresh later.</p>}
      {result && !result.suggestions.length && <p>No new matches right now. Try different genres, review your series catalog, or search directly in your wishlist.</p>}
      {result && ([{ kind: 'genre', title: 'Discover by genre' }, { kind: 'series', title: 'Next missing in your series' }, { kind: 'author', title: 'From your authors' }] as const).map(group => {
        const items = result.suggestions.filter(item => (item.kind ?? 'author') === group.kind);
        return items.length ? <section key={group.kind} aria-label={group.title} className="space-y-4"><h2 className="text-2xl">{group.title}</h2><ul className="shopping-grid">{items.map(item => <li className="shopping-card" key={item.id}>{item.workId ? <ReferenceCover workId={item.workId} title={item.title} author={item.authorName} savedUrl={item.coverUrl} allowReference={online} onResolved={url => { if (url) setState(previous => previous?.owner === owner ? { ...previous, data: { ...previous.data, suggestions: previous.data.suggestions.map(row => row.id === item.id ? { ...row, coverUrl: url } : row) } } : previous); }} /> : <BookCover url={item.coverUrl} title={item.title} shelf />}<div className="space-y-2 min-w-0">{item.genre && <p className="text-xs font-semibold">{item.genre}</p>}<h3 className="text-lg">{item.title}</h3><p>{item.authorName}</p>{item.rating && <p className="text-xs font-semibold">{item.rating.average.toFixed(2)}/5 · {item.rating.count.toLocaleString()} Open Library ratings</p>}<div className="shopping-note"><strong>About the book</strong><p>{item.summary || 'No book summary is available from the metadata.'}</p></div><p className="text-xs text-gray-500">{item.summary ? 'Summary from Open Library' : item.source === 'catalog' ? 'Your series catalog' : 'Open Library'}{item.publicationYear ? ` · ${item.publicationYear}` : ' · Publication year unknown'}</p>{(item.summarySourceUrl || item.sourceUrl) && <a href={item.summarySourceUrl || item.sourceUrl!} target="_blank" rel="noopener noreferrer" className="text-xs underline">Book details</a>}<p className="text-xs text-gray-500">Check the edition before buying.</p><Button size="sm" disabled={!online || !!saving || added.has(item.id)} onClick={() => void save(item)}>{added.has(item.id) ? 'On your wishlist' : saving === item.id ? 'Adding…' : 'Add to wishlist'}</Button></div></li>)}</ul></section> : null;
      })}
    </>}
  </div>;
}
