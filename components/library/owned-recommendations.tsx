'use client'
import { useEffect, useRef, useState } from 'react'
import { useCacheOwner } from '@/lib/offline/owner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BookCover } from './book-cover'
import { BookDetailsDialog } from './book-details-dialog'
import type { OwnedPick, OwnedFilters } from '@/lib/recommendations/owned'
import type { UpNext } from '@/lib/reading/up-next'
type Result = { userId: string; suggestions: OwnedPick[]; genres: string[]; queue: UpNext; feedbackRevision: string | null; hiddenCount: number }
const defaults: OwnedFilters = { genre: '', maxPages: null, includeUnknownLength: true, includeLoaned: false }
export function OwnedRecommendations() {
  const owner = useCacheOwner(), ownerRef = useRef(owner); ownerRef.current = owner
  const [result, setResult] = useState<Result | null>(null), [filters, setFilters] = useState(defaults), [applied, setApplied] = useState(defaults), [revision, setRevision] = useState(0), [error, setError] = useState(''), [loading, setLoading] = useState(true), [busy, setBusy] = useState(''), [openBook, setOpenBook] = useState<string | null>(null)
  const lifetime = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller; setResult(null); setError(''); setLoading(true); setBusy('')
    if (!owner) { setLoading(false); return () => controller.abort() }
    const params = new URLSearchParams({ genre: applied.genre, includeLoaned: String(applied.includeLoaned), includeUnknownLength: String(applied.includeUnknownLength) }); if (applied.maxPages !== null) params.set('maxPages', String(applied.maxPages))
    fetch(`/api/recommendations/owned?${params}`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Unable to choose from your books.')
      if (data.userId !== owner || !Array.isArray(data.suggestions)) throw new Error('The response did not match your account. Refresh and sign in again.')
      if (!controller.signal.aborted) setResult(data)
    }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load suggestions.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [owner, applied, revision])
  async function act(action: 'not-now' | 'not-for-me' | 'reset' | 'queue', bookId: string | null) {
    if (busy || !result) return
    const currentOwner = owner, signal = lifetime.current?.signal; setBusy(bookId ?? 'reset'); setError('')
    try {
      const body = action === 'queue' ? { revision: result.queue.revision, bookIds: [...result.queue.bookIds, bookId] } : { revision: result.feedbackRevision, bookId, action }
      const response = await fetch(action === 'queue' ? '/api/reading/up-next' : '/api/recommendations/owned', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify(body) }), data = await response.json()
      if (!response.ok) throw new Error(data.message ?? 'Unable to save this choice.')
      if (ownerRef.current === currentOwner && !signal?.aborted) {
        if (action === 'queue') setResult(previous => previous ? { ...previous, queue: data } : previous)
        else setRevision(value => value + 1)
      }
    } catch (error) { if (ownerRef.current === currentOwner && !signal?.aborted) setError(error instanceof Error ? error.message : 'Unable to save this choice.') }
    finally { if (ownerRef.current === currentOwner && !signal?.aborted) setBusy('') }
  }
  return <section aria-label="Read what you own" className="space-y-5">
    <p className="text-sm text-gray-500">Choose from your unread collection. Personal ratings, your Up Next choices and confirmed series progress can help rank the picks. Open “Why this pick” to see the evidence behind each suggestion.</p>
    <form className="shopping-readiness space-y-3" onSubmit={event => { event.preventDefault(); setApplied({ ...filters }); setRevision(value => value + 1) }}><div className="flex flex-wrap gap-4 items-end"><label className="text-sm">Genre<select className="block border rounded-lg p-2 mt-1" value={filters.genre} onChange={event => setFilters(previous => ({ ...previous, genre: event.target.value }))}><option value="">Any genre</option>{(result?.genres ?? (filters.genre ? [filters.genre] : [])).map(genre => <option key={genre} value={genre}>{genre}</option>)}</select></label><Input label="Maximum edition pages (optional)" type="number" min={1} max={1000000} value={filters.maxPages ?? ''} onChange={event => setFilters(previous => ({ ...previous, maxPages: event.target.value ? Number(event.target.value) : null }))} /></div><div className="flex flex-wrap gap-4 text-sm"><label><input type="checkbox" checked={filters.includeUnknownLength} onChange={event => setFilters(previous => ({ ...previous, includeUnknownLength: event.target.checked }))} /> Include unknown edition lengths</label><label><input type="checkbox" checked={filters.includeLoaned} onChange={event => setFilters(previous => ({ ...previous, includeLoaned: event.target.checked }))} /> Include books on loan</label></div><Button type="submit" size="sm" variant="secondary" disabled={loading || !!busy}>Choose from my books</Button></form>
    {error && <p role="alert">{error} <button className="underline" type="button" disabled={!!busy} onClick={() => setRevision(value => value + 1)}>Refresh owned picks</button></p>}
    {loading && <p role="status">Choosing from your unread books…</p>}
    {result && !result.suggestions.length && <p>No eligible books match these choices. Try a broader filter or restore dismissed suggestions.</p>}
    {result && <><ul className="shopping-grid">{result.suggestions.map(book => <li key={book.id} className="shopping-card"><BookCover url={book.coverUrl} title={book.title} shelf /><div className="space-y-3 min-w-0"><h2 className="text-xl"><button type="button" className="text-left hover:underline" onClick={() => setOpenBook(book.id)}>{book.title}</button></h2><p>{book.authorName}</p><p className="text-sm text-gray-500">{book.loanedTo ? 'On loan' : 'At home'} · {book.totalPages == null ? 'Edition length unknown' : `${book.totalPages} pages`}</p><p className="shopping-note">{book.summary ?? 'No book summary is available from the saved catalog metadata.'}</p><details className="text-sm"><summary className="cursor-pointer">Why this pick</summary><ul className="list-disc pl-5 mt-2 space-y-1">{book.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></details><div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => setOpenBook(book.id)}>Open book</Button><Button size="sm" variant="secondary" disabled={!!busy || result.queue.bookIds.includes(book.id) || result.queue.bookIds.length >= 5} onClick={() => void act('queue', book.id)}>{result.queue.bookIds.includes(book.id) ? 'In Up Next' : result.queue.bookIds.length >= 5 ? 'Up Next is full' : 'Add to Up Next'}</Button></div><div className="flex flex-wrap gap-4 text-sm"><button type="button" disabled={!!busy} className="underline" onClick={() => void act('not-now', book.id)}>Not now</button><button type="button" disabled={!!busy} className="underline" onClick={() => void act('not-for-me', book.id)}>Not for me</button></div></div></li>)}</ul><p className="text-xs text-gray-500">“Not now” hides a pick for seven days. “Not for me” hides it until you restore dismissed suggestions. Neither changes ownership, reading status or your wishlist.</p>{result.hiddenCount > 0 && <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => void act('reset', null)}>Restore dismissed suggestions</Button>}</>}
    {openBook && <BookDetailsDialog key={`${owner}:${openBook}`} bookId={openBook} onClose={() => setOpenBook(null)} onChanged={() => setRevision(value => value + 1)} />}
  </section>
}
