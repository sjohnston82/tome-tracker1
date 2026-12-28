'use client';
import { SearchInput } from '@/components/ui/search-input';
import { bookSearchSuggestions } from '@/lib/books/search-suggestions';
import Link from 'next/link';
import { useUndo } from '@/components/library/undo-provider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BookCover } from '@/components/library/book-cover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCacheOwner } from '@/lib/offline/owner';
import { cacheRevision, cacheWishlistData, getCachedWishlist } from '@/lib/offline/db';
import { downloadCovers } from '@/lib/offline/covers';
import { allowedCoverURL } from '@/lib/metadata/offline-cover-url';
import { authorSortKey } from '@/lib/books/author-sort';
import type { SearchResult } from '@/lib/metadata/types';
import type { WishlistInput, WishlistItem } from '@/lib/wishlist/validation';
import { QuickCapture } from '@/components/wishlist/quick-capture';
import { captureSearch } from '@/lib/wishlist/capture';
import { WishlistCoverOptions } from '@/components/wishlist/cover-options';

const empty: WishlistInput = { title: '', authorName: '', isbn13: null, coverUrl: null, publicationYear: null, note: '' };
type Editor = { input: WishlistInput; item?: WishlistItem; purchase?: boolean };
export default function WishlistPage() {
  const owner = useCacheOwner();
  const { offerUndo } = useUndo();
  const [items, setItems] = useState<WishlistItem[]>([]), [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(true), [cached, setCached] = useState(false);
  const [query, setQuery] = useState(''), [results, setResults] = useState<SearchResult[]>([]), [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState(''), [sort, setSort] = useState('author');
  const [editor, setEditor] = useState<Editor | null>(null), [remove, setRemove] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const search = useRef<AbortController | null>(null);
  const lifetime = useRef<AbortController | null>(null);
  const editorSection = useRef<HTMLElement | null>(null);
  const refreshVersion = useRef(0);
  const editorKey = editor ? `${editor.item?.id ?? 'new'}:${editor.purchase ?? false}` : '';
  useEffect(() => { if (editorKey) editorSection.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }, [editorKey]);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const run = ++refreshVersion.current;
    if (!owner) { setItems([]); setLoading(false); return; }
    const revision = cacheRevision();
    try {
      const response = await fetch('/api/wishlist', { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Could not refresh your wishlist.');
      const data = await response.json();
      if (signal?.aborted || run !== refreshVersion.current) return;
      setItems(data.items); setCached(false);
      try { await cacheWishlistData(data.items, owner, revision); } catch { setMessage('Your list is saved online, but offline storage is unavailable.'); }
    } catch (cause) {
      if (signal?.aborted || run !== refreshVersion.current) return;
      const saved = await getCachedWishlist(owner).catch(() => null);
      if (signal?.aborted || run !== refreshVersion.current) return;
      if (saved) { setItems(saved.items); setCached(true); }
      else setError(cause instanceof Error ? cause.message : 'Could not load your wishlist.');
    } finally { if (!signal?.aborted && run === refreshVersion.current) setLoading(false); }
  }, [owner]);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    setItems([]); setLoading(true); setEditor(null); setResults([]); setError('');
    setQuery(''); setFilter(''); setCached(false); setBusy(false); setMessage(''); setRemove(null);
    setOnline(navigator.onLine);
    void refresh(controller.signal);
    const connected = () => { setOnline(true); void refresh(controller.signal); };
    const disconnected = () => setOnline(false);
    window.addEventListener('online', connected); window.addEventListener('offline', disconnected);
    return () => { controller.abort(); search.current?.abort(); window.removeEventListener('online', connected); window.removeEventListener('offline', disconnected); };
  }, [refresh]);

  async function mutate(path: string, method: string, body: unknown) {
    const signal = lifetime.current?.signal;
    if (!owner || signal?.aborted) return false;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-Undo': 'on' }, body: JSON.stringify(body), signal });
      const data = await response.json();
      if (signal?.aborted) return false;
      if (!response.ok) throw new Error(data.message || 'Could not save changes.');
      if (data.book?.undo) offerUndo(data.book.undo, 'Book marked purchased.');
      if (!editor?.item && method === 'POST') { search.current?.abort(); setSearching(false); setQuery(''); setResults([]); }
      setEditor(null); setRemove(null);
      setMessage(data.book ? 'Your copy was added to the library as Unread.' : data.added === false ? 'Already on your wishlist. Your saved details were kept.' : method === 'DELETE' ? 'Removed from wishlist.' : 'Wishlist saved.');
      await refresh(signal);
      return true;
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Could not save changes.'); return false; }
    finally { if (!signal?.aborted) setBusy(false); }
  }
  useEffect(() => { const refreshList = () => { void refresh(lifetime.current?.signal); }; window.addEventListener('tome-library-changed', refreshList); return () => window.removeEventListener('tome-library-changed', refreshList); }, [refresh]);
  const visible = items.filter(item => `${item.title} ${item.authorName} ${item.note}`.toLowerCase().includes(filter.toLowerCase())).sort((a, b) => sort === 'recent' ? b.createdAt.localeCompare(a.createdAt) : sort === 'title' ? a.title.localeCompare(b.title) : authorSortKey(a.authorName).localeCompare(authorSortKey(b.authorName)) || a.title.localeCompare(b.title));
  const editable = online && !cached && !busy;
  return <div className="max-w-6xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-6">
    <header className="page-heading"><p className="page-kicker">For your next bookshop visit</p><h1 className="text-3xl font-bold">Wishlist</h1><p className="page-subtitle">Books to look for next time you browse the shelves. These are separate from books you own.</p><Link href="/shopping" className="shopping-entry">Open shopping mode →</Link><Link href="/recommendations" className="ml-4 text-sm underline">Find your next book</Link></header>
    {error && <p role="alert" className="rounded-lg bg-red-50 text-red-700 p-3">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-blue-50 text-blue-800 p-3">{message}</p>}
    {(!online || cached) && <p role="status" className="rounded-lg border p-3">{cached ? 'Showing your last saved shopping list. Ownership information may be out of date.' : 'You are offline.'} Browsing is available; reconnect to search or change your list. {online && <button type="button" className="underline ml-2" onClick={() => { setError(''); void refresh(lifetime.current?.signal); }}>Retry refresh</button>}</p>}
    <QuickCapture key={owner ?? "signed-out"} disabled={!editable || !owner} onSave={input => mutate("/api/wishlist", "POST", input)} />
    <section id="wishlist-catalog-search" aria-label="Find a book" className="wishlist-search border p-5 space-y-4 scroll-mt-24">
      {editor?.item && !editor.purchase && <p className="text-sm">Finding details for <strong>{editor.item.title}</strong>. Choose a result, review the changes below, then save to update this entry.</p>}
      <form className="flex flex-col sm:flex-row gap-3 sm:items-end" onSubmit={async event => {
        event.preventDefault(); search.current?.abort(); const request = new AbortController(); search.current = request;
        setSearching(true); setError(''); setResults([]);
        try {
          const response = await fetch(`/api/lookup/search?q=${encodeURIComponent(query.trim())}`, { signal: request.signal });
          const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Search failed.');
          if (!request.signal.aborted) { setResults(data.results ?? []); if (!data.results?.length) setMessage('No matches found. Try adding the author, or enter the book manually.'); }
        } catch (cause) { if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'Search failed.'); }
        finally { if (!request.signal.aborted) setSearching(false); }
      }}>
        <div className="flex-1"><SearchInput label="Title, author, or ISBN" catalog value={query} onValueChange={value => { search.current?.abort(); setSearching(false); setQuery(value); }} onSuggestionSelect={suggestion => { if (suggestion.book) { search.current?.abort(); setSearching(false); setResults([suggestion.book]); } }} minLength={2} maxLength={300} required disabled={!online} /></div>
        <Button type="submit" loading={searching} disabled={!online || cached || busy}>Search books</Button>
        <Button type="button" variant="secondary" disabled={!editable} onClick={() => setEditor({ input: { ...empty } })}>Enter manually</Button>
      </form>
      <ul className="grid gap-3 sm:grid-cols-2">{results.map((book, index) => <li key={`${book.title}:${index}`}><button type="button" aria-label={`Choose ${book.title} by ${book.authors.join(" & ") || "Unknown author"}`} disabled={!editable} className="flex gap-3 border rounded-lg p-3 text-left w-full hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50" onClick={() => { setResults([]); const cover = book.coverUrl?.replace(/^http:/, 'https:'); setEditor({ ...(editor?.item && !editor.purchase ? { item: editor.item } : {}), input: { ...empty, ...(editor?.item && !editor.purchase ? { note: editor.input.note } : {}), title: book.title, authorName: book.authors.join(' & ') || 'Unknown author', isbn13: book.isbn13 ?? null, publicationYear: book.publishedYear ?? null, coverUrl: cover && allowedCoverURL(cover) ? cover : null } }); }}><BookCover url={book.coverUrl ?? null} title={book.title} thumbnail /><span><strong className="block">{book.title}</strong><span className="block text-sm text-gray-500">{book.authors.join(' & ') || 'Unknown author'}</span><span className="block text-xs text-gray-500">{[book.publishedYear, book.isbn13].filter(Boolean).join(' · ')}</span></span></button></li>)}</ul>
    </section>
    {editor && <section ref={editorSection} aria-label={editor.purchase ? 'Confirm your copy' : 'Wishlist details'} className="wishlist-editor scroll-mt-24 border p-5 space-y-4">
      <h2 className="text-xl font-semibold">{editor.purchase ? 'Confirm your copy' : editor.item ? 'Edit wishlist book' : 'Save to wishlist'}</h2>
      <p className="text-sm text-gray-500">{editor.purchase ? 'Check the title and edition ISBN against the copy you bought. Clear the ISBN if you are unsure. Confirming adds one Unread book and removes this wishlist entry.' : 'Check the details before saving. A cover is a reference image; used editions can look different.'}</p>
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void mutate(editor.item ? `/api/wishlist/${editor.item.id}` : '/api/wishlist', editor.purchase ? 'POST' : editor.item ? 'PATCH' : 'POST', { ...editor.input, ...(editor.item ? { version: editor.item.version } : {}) }); }}>
        {editor.item && !editor.purchase && <Button type="button" variant="secondary" disabled={!editable} onClick={() => { setQuery(captureSearch(editor.input.title, editor.input.authorName, editor.input.isbn13)); setResults([]); document.getElementById('wishlist-catalog-search')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }}>Find details for this entry</Button>}
        <div className="flex gap-4"><BookCover url={editor.input.coverUrl} title={editor.input.title} /><div className="flex-1 min-w-0 space-y-3"><Input label="Book title" required maxLength={500} value={editor.input.title} onChange={event => setEditor({ ...editor, input: { ...editor.input, title: event.target.value } })} /><Input label="Author" required maxLength={500} value={editor.input.authorName} onChange={event => setEditor({ ...editor, input: { ...editor.input, authorName: event.target.value } })} /></div></div>
        <Input label="ISBN (optional)" value={editor.input.isbn13 ?? ''} maxLength={32} onChange={event => setEditor({ ...editor, input: { ...editor.input, isbn13: event.target.value || null } })} />
        <WishlistCoverOptions key={editorKey} title={editor.input.title} author={editor.input.authorName} isbn={editor.input.isbn13} hasCover={!!editor.input.coverUrl} disabled={!editable} onSelect={coverUrl => setEditor({ ...editor, input: { ...editor.input, coverUrl } })} />
        <label className="block text-sm font-medium">Shopping note<textarea className="block w-full rounded-lg border bg-transparent p-2 mt-1" rows={3} maxLength={2000} placeholder="Recommended on YouTube, preferred edition, or anything to remember…" value={editor.input.note} onChange={event => setEditor({ ...editor, input: { ...editor.input, note: event.target.value } })} /></label>
        {editor.input.coverUrl && <button type="button" className="text-sm underline" onClick={() => setEditor({ ...editor, input: { ...editor.input, coverUrl: null } })}>Remove reference cover</button>}
        <div className="flex gap-3"><Button type="submit" loading={busy} disabled={!editable}>{editor.purchase ? 'Confirm and add to library' : 'Save wishlist book'}</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => setEditor(null)}>Cancel</Button></div>
      </form>
    </section>}
    <section aria-label="Shopping list" className="space-y-4">
      <div className="flex flex-wrap justify-between items-end gap-3"><h2 className="text-xl font-semibold">Your shopping list <span className="text-gray-500">({items.length})</span></h2><Button variant="secondary" disabled={!editable || !items.length} onClick={async () => {
        setBusy(true); setError('');
        try { const revision = cacheRevision(); const stored = await cacheWishlistData(items, owner!, revision); if (!stored) throw new Error('Local storage was cleared. Refresh before downloading.'); const result = await downloadCovers(items.flatMap(item => item.coverUrl ? [item.coverUrl] : []), (done, total) => setMessage(`Saving covers for shopping… ${done}/${total}`)); setMessage(`Shopping list saved on this device. ${result.downloaded} cover images saved; ${result.failed + result.unsupported} unavailable. Open this page once while online before using it offline.`); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not prepare offline list.'); } finally { setBusy(false); }
      }}>Save for offline shopping</Button></div>
      <div className="flex flex-wrap items-end gap-3"><div className="flex-1"><SearchInput label="Find in wishlist" value={filter} onValueChange={setFilter} suggestions={bookSearchSuggestions(items)} /></div><label className="text-sm">Sort by<select className="block p-2 border rounded-lg bg-white dark:bg-gray-900" value={sort} onChange={event => setSort(event.target.value)}><option value="author">Author last name</option><option value="title">Title</option><option value="recent">Recently saved</option></select></label></div>
      {loading ? <p role="status">Loading wishlist…</p> : !items.length ? <p className="border rounded-xl p-6 text-gray-500">Your wishlist is empty. Search for a book above or enter one manually.</p> : !visible.length ? <p>No wishlist books match your search.</p> : <ul className="grid gap-4 sm:grid-cols-2">{visible.map(item => <li key={item.id} className="wishlist-card flex gap-4 border"><BookCover url={item.coverUrl} title={item.title} /><div className="min-w-0 flex-1 space-y-2"><h3 className="font-semibold text-lg break-words">{item.title}</h3><p>{item.authorName}</p>{(item.authorName === "Unknown author" || item.title.startsWith("Book link: ") || item.title.startsWith("ISBN ")) && <p className="text-sm text-amber-700">Saved for later — details to check</p>}{item.isbn13 && <p className="text-xs text-gray-500">ISBN {item.isbn13}</p>}{item.note && <p className="text-sm whitespace-pre-wrap break-words text-gray-600 dark:text-gray-300">{item.note}</p>}{item.ownedBookId && <Link className="block text-sm text-green-700 underline" href={`/library/book/${item.ownedBookId}`}>Already owned — view your copy</Link>}<div className="flex flex-wrap gap-3 text-sm"><button disabled={!editable} className="text-blue-600 underline disabled:opacity-50" onClick={() => setEditor({ input: { ...item }, item })}>Edit</button>{!item.ownedBookId && <button disabled={!editable} className="text-blue-600 underline disabled:opacity-50" onClick={() => setEditor({ input: { ...item }, item, purchase: true })}>Bought it</button>}<button disabled={!editable} className="text-gray-500 underline disabled:opacity-50" onClick={() => setRemove(item.id)}>Remove</button></div>{remove === item.id && <div className="text-sm space-y-2"><p>Remove from wishlist? Your library will not change.</p><button disabled={busy} className="text-red-600 underline mr-4" onClick={() => void mutate(`/api/wishlist/${item.id}`, 'DELETE', { version: item.version })}>Confirm removal</button><button disabled={busy} className="underline" onClick={() => setRemove(null)}>Keep book</button></div>}</div></li>)}</ul>}
    </section>
  </div>;
}
