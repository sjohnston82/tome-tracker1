'use client'
import { useEffect, useRef, useState } from 'react'
import { useCacheOwner } from '@/lib/offline/owner'
import { Button } from '@/components/ui/button'
import { BookCover } from './book-cover'
import { BookDetailsLink } from './book-details-link'
import type { UpNext as Queue } from '@/lib/reading/up-next'
type Author = { name: string; books: { id: string; title: string; readingStatus?: string; loanedTo?: string | null }[] }
export function UpNext({ authors, onOpenBook }: { authors: Author[]; onOpenBook?: (id: string) => void }) {
  const owner = useCacheOwner(), scope = useRef(owner); scope.current = owner
  const [queue, setQueue] = useState<Queue | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [selected, setSelected] = useState('')
  async function load() {
    const requestOwner = owner
    try { const response = await fetch('/api/reading/up-next', { cache: 'no-store' }); const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Unable to load Up Next.'); if (scope.current === requestOwner) { setQueue(data); setError('') } } catch (error) { if (scope.current === requestOwner) setError(error instanceof Error ? error.message : 'Unable to load Up Next.') }
  }
  useEffect(() => { setQueue(null); setSelected(''); setError(''); setBusy(false); void load() }, [owner])
  async function save(ids: string[]) {
    if (busy || !queue) return
    const requestOwner = owner
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/reading/up-next', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: queue.revision, bookIds: ids }) }), data = await response.json()
      if (!response.ok) throw new Error(data.message ?? 'Unable to save your queue.')
      if (scope.current === requestOwner) { setQueue(data); setSelected('') }
    } catch (error) { if (scope.current === requestOwner) setError(error instanceof Error ? error.message : 'Your queue could not be saved.') }
    finally { if (scope.current === requestOwner) setBusy(false) }
  }
  const choices = authors.flatMap(author => author.books.filter(book => book.readingStatus === 'UNREAD' && !book.loanedTo && !queue?.bookIds.includes(book.id)).map(book => ({ ...book, author: author.name }))).sort((a, b) => a.title.localeCompare(b.title))
  return <section aria-label="Up Next" className="space-y-4">
    <p className="text-sm text-gray-500">A short reading queue from books you own. Books to buy belong in your wishlist.</p>
    {error && <p role="alert">{error} <button type="button" className="underline" disabled={busy} onClick={() => void load()}>Refresh queue</button></p>}
    {!queue && !error && <p role="status">Loading Up Next…</p>}
    {queue && <>
      {!queue.books.length && <p>No books queued yet. Choose up to five unread books.</p>}
      <ol className="space-y-3">{queue.books.map((book, index) => <li key={book.id} className="flex items-start gap-3"><BookCover url={book.coverUrl} title={book.title} thumbnail /><div className="min-w-0 flex-1"><BookDetailsLink bookId={book.id} onOpenBook={onOpenBook} className="font-medium underline">{book.title}</BookDetailsLink><p className="text-sm text-gray-500">{book.author.name}{book.loanedTo ? ' · On loan' : ''}{book.readingStatus !== 'UNREAD' ? ' · Reading status changed' : ''}</p><div className="flex flex-wrap gap-3 text-sm mt-2"><button type="button" disabled={busy || index === 0} aria-label={`Move ${book.title} earlier`} onClick={() => { const ids = [...queue.bookIds]; [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]]; void save(ids) }}>↑ Earlier</button><button type="button" disabled={busy || index === queue.books.length - 1} aria-label={`Move ${book.title} later`} onClick={() => { const ids = [...queue.bookIds]; [ids[index + 1], ids[index]] = [ids[index], ids[index + 1]]; void save(ids) }}>↓ Later</button><button type="button" disabled={busy} aria-label={`Remove ${book.title} from Up Next`} onClick={() => void save(queue.bookIds.filter(id => id !== book.id))}>Remove</button></div></div></li>)}</ol>
      {queue.books.length < 5 && <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); if (selected) void save([...queue.bookIds, selected]) }}><label className="text-sm flex-1 min-w-48">Unread book at home<select className="block w-full p-2 border rounded-lg mt-1" value={selected} onChange={event => setSelected(event.target.value)} required><option value="">Choose a book</option>{choices.map(book => <option key={book.id} value={book.id}>{book.title} — {book.author}</option>)}</select></label><Button type="submit" size="sm" disabled={busy || !selected}>Add to Up Next</Button></form>}
      <p className="text-xs text-gray-500">{queue.books.length}/5 queued. Open a title to start its normal reading log. Remove it here when you are ready; its library record is kept.</p>
    </>}
  </section>
}
