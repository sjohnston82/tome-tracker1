"use client";
import { SearchInput } from '@/components/ui/search-input';
import { bookSearchSuggestions } from '@/lib/books/search-suggestions';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { BookCover } from '@/components/library/book-cover';
import { ReferenceCover } from '@/components/series/reference-cover';
import { PurchaseReview } from '@/components/shopping/purchase-review';
import { ShoppingDeviceStatus } from '@/components/shopping/device-status';
import { BrandedLoading } from '@/components/layout/branded-loading';
import { useShopping } from '@/lib/shopping/use-shopping';
import { authorSortKey } from '@/lib/books/author-sort';
import { searchShoppingBooks, type ShoppingItem } from '@/lib/shopping/model';
const time = (value: string) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export default function ShoppingPage() {
  const shopping = useShopping();
  const { owner, data, loading, online, busy, error, message, covers, refresh, prepare, buy, rememberCover } = shopping;
  const [query, setQuery] = useState(''), [ownedQuery, setOwnedQuery] = useState(''), [source, setSource] = useState('all');
  const [includeOwned, setIncludeOwned] = useState(false), [limit, setLimit] = useState(24), [editor, setEditor] = useState<ShoppingItem | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [seriesLimits, setSeriesLimits] = useState<Record<string, number>>({});
  const review = useRef<HTMLDivElement>(null);
  useEffect(() => { setEditor(null); setQuery(''); setOwnedQuery(''); setSource('all'); setIncludeOwned(false); setLimit(24); setExpanded(new Set()); setSeriesLimits({}); }, [owner]);
  useEffect(() => { if (editor) { review.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true }); review.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); } }, [editor?.id]);
  useEffect(() => { setLimit(24); setSeriesLimits({}); }, [query, source, includeOwned]);
  const snapshot = data?.snapshot;
  const items = snapshot?.items ?? [];
  const wanted = items.filter(item => !item.ownedBookId).length;
  const filtered = items.filter(item => (includeOwned || !item.ownedBookId) && (source === 'all' || (source === 'wishlist' ? item.wishlist : item.series.length)) && `${item.title} ${item.authorName} ${item.note} ${item.isbn13 ?? ''} ${item.series.map(link => link.name).join(' ')}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const wishlist = filtered.filter(item => item.wishlist);
  const grouped = new Map<string, { id: string; name: string; author: string; items: ShoppingItem[] }>();
  for (const item of filtered) {
    if (item.ownedBookId) continue;
    for (const link of item.series) {
      let group = grouped.get(link.id);
      if (!group) { group = { id: link.id, name: link.name, author: item.authorName, items: [] }; grouped.set(link.id, group); }
      group.items.push(item);
    }
  }
  const seriesGroups = [...grouped.values()].sort((a, b) => authorSortKey(a.author).localeCompare(authorSortKey(b.author)) || a.name.localeCompare(b.name));
  for (const group of seriesGroups) group.items.sort((a, b) => {
    const position = (item: ShoppingItem) => {
      const value = item.series.find(link => link.id === group.id)?.position;
      return value === null || value === undefined || !Number.isFinite(Number(value)) ? Infinity : Number(value);
    };
    return position(a) - position(b) || a.title.localeCompare(b.title);
  });
  const ownMatches = searchShoppingBooks(snapshot?.books ?? [], ownedQuery);
  const editable = online && !!data && !data.cached && !busy;
  const renderBooks = (books: ShoppingItem[]) => <ul className="shopping-grid">{books.map(item => <li key={`${owner}:${item.id}`} className="shopping-card"><div className="shopping-cover">{item.workId ? <ReferenceCover workId={item.workId} title={item.title} author={item.authorName} savedUrl={item.coverUrl} allowReference={online && !!data && !data.cached} onResolved={url => rememberCover(item, url)} /> : <BookCover url={item.coverUrl} title={item.title} shelf />}</div><div className="min-w-0 space-y-2"><div className="flex flex-wrap gap-2 text-xs">{item.wishlist && <span className="shopping-badge">Wishlist</span>}{item.series.length > 0 && <span className="shopping-badge">{item.ownedBookId ? 'Series' : 'Missing from series'}</span>}</div><h3>{item.title}</h3><p>{item.authorName}</p>{item.series.map(link => <p className="text-xs text-gray-500" key={link.id}>{link.name}{link.position !== null ? ` · #${link.position}` : ' · Order unknown'}{!link.confirmed && ' · Order unverified'}</p>)}{item.needsReview && <p className="text-xs text-amber-700">Similar catalog entries — check the exact edition.</p>}{item.note && <p className="shopping-note">{item.note}</p>}{item.isbn13 && <p className="text-xs text-gray-500">ISBN {item.isbn13}</p>}{(item.publicationYear === null || item.publicationYear > Number(snapshot?.syncedAt.slice(0, 4) ?? 0) || /forthcoming|untitled/i.test(item.title)) && <p className="text-xs text-amber-700">Check release date and edition</p>}
          {item.ownedBookId ? <Link className="text-sm underline font-semibold" href={`/library/book/${item.ownedBookId}`}>Already owned — view copy</Link> : <Button size="sm" disabled={!editable} onClick={() => setEditor(item)}>Bought it</Button>}</div></li>)}</ul>;
  if (!owner) return <p className="p-6">Sign in to use shopping mode. <Link className="underline" href="/login?redirect=%2Fshopping">Sign in</Link></p>;
  return <div className="shopping-page max-w-6xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-6">
    <header className="page-heading"><p className="page-kicker">For the next good find</p><h1>Shopping mode</h1><p className="page-subtitle">Your wishlist and missing series books, together for a browse through the shelves.</p><div className="flex flex-wrap gap-5 mt-4 text-sm"><Link href="/wishlist" className="underline">Edit wishlist</Link><Link href="/recommendations" className="underline">Find your next book</Link><Link href="/series" className="underline">Manage series</Link><Link href="/scan" className="underline">Scan a book</Link></div></header>
    {error && <p role="alert" className="rounded-lg bg-red-50 text-red-700 p-3">{error}</p>}{message && <p role="status" className="rounded-lg bg-blue-50 text-blue-800 p-3">{message}</p>}
    <section className="shopping-readiness" aria-label="Shopping readiness">
      <div><h2>{!online ? 'Browsing offline' : data?.cached ? 'Using a saved snapshot' : 'Before you head out'}</h2><p>{data?.savedAt ? `List saved on this device: ${time(data.savedAt)}.` : 'Save your shopping list on this device before you leave.'}</p>{snapshot && <p className="text-sm">{covers ? `${covers.saved} / ${covers.total} book covers saved for offline use.` : 'Cover readiness has not been checked.'}</p>}{snapshot && <><p className="text-sm">Ownership checked: {time(snapshot.syncedAt)} · {snapshot.books.length} physical books.</p><ShoppingDeviceStatus owner={owner} syncedAt={snapshot.syncedAt} savedAt={data?.savedAt ?? null} busy={busy} /></>}<details className="text-sm mt-3"><summary className="cursor-pointer">How offline shopping works</summary><p>Save for shopping before leaving. When the saved confirmation says ready to reopen offline, you can close and reopen the installed app without reception. Cached ownership can be out of date; reconnect before confirming a purchase. Reference covers may differ from used editions.</p></details></div>
      <div className="flex flex-wrap gap-2"><Button disabled={!online || busy || loading} loading={busy} onClick={() => void prepare()}>Save for shopping</Button><Button variant="secondary" disabled={!online || busy} onClick={() => void refresh()}>Refresh list</Button></div>
    </section>
    {loading ? <BrandedLoading message="Putting your shopping list together…" /> : snapshot ? <>
      <details aria-label="Check your shelves" className="shopping-check space-y-3"><summary>Do I already own it?</summary><p className="text-sm text-gray-500">Check a title, author or ISBN against your saved library, including works in omnibus editions.</p><SearchInput suggestions={bookSearchSuggestions(snapshot.books)} label="Search your shelves" placeholder="Title, author or printed ISBN…" type="search" value={ownedQuery} onValueChange={setOwnedQuery} />
        {ownedQuery.trim() && <><p className="text-sm">{ownMatches.length ? `${ownMatches.length} matching physical ${ownMatches.length === 1 ? 'copy' : 'copies'} in this snapshot.` : 'No matches in this snapshot. Scan the ISBN online to check the edition before buying.'}</p><ul className="space-y-3">{ownMatches.slice(0, 20).map(book => <li key={book.id} className="flex gap-3"><BookCover url={book.coverUrl} title={book.title} thumbnail /><div><Link href={`/library/book/${book.id}`} className="font-semibold underline">{book.title}</Link><p className="text-sm">{book.authorName} · Already owned · {book.readingStatus.replaceAll('_', ' ').toLowerCase()}</p>{book.includedTitles.some(title => title.toLocaleLowerCase().includes(ownedQuery.trim().toLocaleLowerCase())) && <p className="text-xs text-gray-500">Includes: {book.includedTitles.filter(title => title.toLocaleLowerCase().includes(ownedQuery.trim().toLocaleLowerCase())).join(', ')}</p>}</div></li>)}</ul>{ownMatches.length > 20 && <p className="text-sm">Showing the first 20 copies. Narrow your search to see a specific edition.</p>}</>}
      </details>
      <section aria-label="Books to look for" className="space-y-4"><div className="flex flex-wrap justify-between gap-3 items-end"><div><h2>Books to look for</h2><p className="text-sm text-gray-500">{wanted} wanted · {items.length - wanted} wishlist matches already owned · filed by author last name</p></div><label className="text-sm">List<select aria-label="Shopping list source" className="block rounded-lg border p-2 bg-white dark:bg-gray-900" value={source} onChange={event => setSource(event.target.value)}><option value="all">Wishlist & missing series</option><option value="wishlist">Wishlist only</option><option value="series">Missing series only</option></select></label></div>
        <SearchInput suggestions={bookSearchSuggestions(items.filter(item => (includeOwned || !item.ownedBookId) && (source === 'all' || (source === 'wishlist' ? item.wishlist : item.series.length))))} label="Find a wanted book" type="search" placeholder="Book, author, series or shopping note…" value={query} onValueChange={setQuery} /><label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={includeOwned} onChange={event => setIncludeOwned(event.target.checked)} />Include already owned wishlist books</label>
        {editor && <div ref={review} className="scroll-mt-24"><PurchaseReview key={`${owner}:${editor.id}`} item={editor} disabled={!editable} busy={busy} onCancel={() => setEditor(null)} onSave={async input => { if (await buy(editor, input)) { setEditor(null); return true; } return false; }} /></div>}
        {!filtered.length && <p className="shopping-empty">{items.length ? 'No books match these filters.' : 'Nothing to hunt for yet. Add a wishlist book or follow a series with missing entries.'}</p>}
        {source !== 'series' && <section aria-label="Wishlist books" className="space-y-4">
          <div><h2>Your wishlist</h2><p className="text-sm text-gray-500">{wishlist.length} {wishlist.length === 1 ? 'book' : 'books'} you've picked out.</p></div>
          {wishlist.length ? renderBooks(wishlist.slice(0, limit)) : <p className="text-sm text-gray-500">{query.trim() ? 'No wishlist books match your search.' : 'Add books to your wishlist to see them here.'}</p>}
          {wishlist.length > limit && <Button variant="secondary" onClick={() => setLimit(value => value + 24)}>Show 24 more wishlist books ({wishlist.length - limit} remaining)</Button>}
        </section>}
        {source !== 'wishlist' && <section aria-label="Series with missing books" className="space-y-3">
          <div><h2>Missing from your series</h2><p className="text-sm text-gray-500">Choose a series to see its missing books. Wishlist picks also appear in their series.</p></div>
          {!seriesGroups.length && <p className="text-sm text-gray-500">No series with missing books match these filters.</p>}
          {seriesGroups.map(group => {
            const open = expanded.has(group.id), shown = seriesLimits[group.id] ?? 24;
            return <section key={group.id} className="shopping-series">
              <h3><button type="button" className="shopping-series-toggle" aria-expanded={open} aria-controls={`shopping-series-${group.id}`} onClick={() => setExpanded(previous => { const next = new Set(previous); if (next.has(group.id)) next.delete(group.id); else next.add(group.id); return next; })}>
                <span className="min-w-0"><span className="shopping-series-name">{group.name}</span><span className="shopping-series-author">{group.author}</span></span>
                <span className="shopping-series-count">{group.items.length} missing <span aria-hidden="true">{open ? '−' : '+'}</span></span>
              </button></h3>
              <div id={`shopping-series-${group.id}`} hidden={!open}>{open && <div className="shopping-series-books space-y-4">
                {renderBooks(group.items.slice(0, shown))}
                {group.items.length > shown && <Button variant="secondary" onClick={() => setSeriesLimits(previous => ({ ...previous, [group.id]: shown + 24 }))}>Show 24 more books in {group.name} ({group.items.length - shown} remaining)</Button>}
              </div>}</div>
            </section>;
          })}
        </section>}

      </section>
    </> : !error && <p>Refresh your shopping list to begin.</p>}
  </div>;
}
