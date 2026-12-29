'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useCacheOwner } from '@/lib/offline/owner'
import { useLibrary } from '@/lib/hooks/useLibrary'
import { ReadingJournal } from '@/components/library/reading-journal'
import { BookSurfaceState, type BookFormState } from '@/components/library/book-surface-state'
export default function JournalPage() {
  const owner = useCacheOwner(), { authors } = useLibrary(), [bookId, setBookId] = useState('')
  const [otherReading, setOtherReading] = useState<{ id: string; title: string; author: string }[]>([])
  useEffect(() => { const controller = new AbortController(); setOtherReading([]); if (owner) void fetch('/api/reading/items', { cache: 'no-store', signal: controller.signal }).then(async response => { if (!response.ok) return; const data = await response.json(); if (!controller.signal.aborted) setOtherReading((data.items ?? []).map((item: { id: string; work: { title: string; authorName: string } }) => ({ id: item.id, title: item.work.title, author: item.work.authorName }))) }).catch(() => {}); return () => controller.abort() }, [owner])
  const [forms, setForms] = useState<Record<string, BookFormState>>({})
  useEffect(() => { setBookId(''); setForms({}) }, [owner])
  const blocked = Object.values(forms).some(form => form.dirty || form.busy)
  const report = useCallback((id: string, state: BookFormState | null) => setForms(previous => {
    if (state === null) { const next = { ...previous }; delete next[id]; return next }
    if (previous[id]?.dirty === state.dirty && previous[id]?.busy === state.busy) return previous
    return { ...previous, [id]: state }
  }), [])
  useEffect(() => { if (!blocked) return; const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn) }, [blocked])
  const books = [...authors.flatMap(author => author.books.map((book: { id: string; title: string }) => ({ ...book, author: author.name }))), ...otherReading].sort((a, b) => a.title.localeCompare(b.title))
  return <div className="max-w-4xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-6"><header className="page-heading"><p className="page-kicker">Keep what stays with you</p><h1>Reading journal</h1><p className="page-subtitle">Thoughts, questions, quotes and summaries from your reading.</p></header>{!owner ? <Link href="/login" className="underline">Sign in to open your private journal</Link> : <BookSurfaceState.Provider value={report}><label className="block text-sm">Write or browse a book’s notes<select className="block w-full border rounded-lg p-2 mt-2" disabled={blocked} value={bookId} onChange={event => setBookId(event.target.value)}><option value="">Search across all books</option>{books.map(book => <option key={book.id} value={book.id}>{book.title} — {book.author}</option>)}</select></label>{blocked && <p className="text-sm">Save or cancel your note before switching books.</p>}<ReadingJournal key={`${owner}:${bookId}`} bookId={bookId || undefined} /></BookSurfaceState.Provider>}</div>
}
