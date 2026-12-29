'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useCacheOwner } from '@/lib/offline/owner'
import { useUndo } from '@/components/library/undo-provider'
import { Button } from '@/components/ui/button'
import { loanDueState } from '@/lib/books/loan-display'
type Current = { id: string; updatedAt: string; title: string; author: string; borrower: string; loanedOn: string | null; dueOn: string | null }
type History = { id: string; bookId: string | null; title: string; authorName: string; borrower: string; loanedOn: string | null; dueOn: string | null; returnedAt: string | null }
export default function LoansPage() {
  const owner = useCacheOwner(), { offerUndo } = useUndo(), scope = useRef(owner); scope.current = owner
  const [current, setCurrent] = useState<Current[]>([]), [history, setHistory] = useState<History[]>([]), [error, setError] = useState(''), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [reload, setReload] = useState(0), [today, setToday] = useState(''), [online, setOnline] = useState(true)
  useEffect(() => { const update = () => { setOnline(navigator.onLine); const now = new Date(); setToday(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)) }; update(); window.addEventListener('focus', update); window.addEventListener('online', update); window.addEventListener('offline', update); const refresh = () => setReload(value => value + 1); window.addEventListener('tome-library-changed', refresh); return () => { window.removeEventListener('focus', update); window.removeEventListener('online', update); window.removeEventListener('offline', update); window.removeEventListener('tome-library-changed', refresh) } }, [])
  useEffect(() => {
    const controller = new AbortController(); setCurrent([]); setHistory([]); setLoading(true); setError(''); setBusy(false)
    if (owner) void fetch('/api/library/loans', { cache: 'no-store', signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Could not load loans.'); if (!controller.signal.aborted) { setCurrent(data.current); setHistory(data.history) } }).catch(error => { if (!controller.signal.aborted) setError(error.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) }); else setLoading(false)
    return () => controller.abort()
  }, [owner, reload])
  async function returned(book: Current) {
    if (busy || !online || !owner) return
    const account = owner; setBusy(true); setError('')
    try {
      const response = await fetch('/api/library/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'patch', books: [{ id: book.id, updatedAt: book.updatedAt }], changes: { loanedTo: null } }) }); const data = await response.json()
      if (scope.current !== account) return
      if (!response.ok) throw new Error(data.message || 'The return could not be saved. Refresh loans before retrying.')
      offerUndo(data.undo, 'Book marked returned. Lending history is retained.'); setReload(value => value + 1)
    } catch (error) { if (scope.current === account) setError(error instanceof Error ? error.message : 'Could not save return.') }
    finally { if (scope.current === account) setBusy(false) }
  }
  return <div className="max-w-4xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-5"><header className="page-heading"><p className="page-kicker">Your copies, lent with care</p><h1>Loans &amp; returns</h1><p className="page-subtitle">Private lending reminders and the history of copies you’ve shared.</p></header><Link href="/library" className="underline text-sm">Back to library</Link>{loading && <p role="status">Loading loans…</p>}{error && <p role="alert">{error}</p>}{!online && <p>Reconnect before saving returns.</p>}<Button variant="secondary" disabled={busy || loading || !online} onClick={() => setReload(value => value + 1)}>Refresh loans</Button>
    <section className="space-y-3"><h2>Currently on loan ({current.length})</h2><p className="text-sm">Deadlines are reminders for you here. No messages are sent to borrowers. Set or change them in Your copy &amp; lending on a book.</p>{!loading && !current.length && <p>No copies are currently marked on loan.</p>}{current.map(book => <div className="shopping-check flex flex-wrap justify-between gap-3" key={book.id}><div><Link className="underline" href={`/library/book/${book.id}`}>{book.title}</Link><p className="text-sm">{book.author} · Lent to {book.borrower} · {book.loanedOn || 'Date unknown'}</p><p className={book.dueOn && today && book.dueOn <= today ? 'text-amber-700 font-medium text-sm' : 'text-sm'}>{today ? loanDueState(book.dueOn, today) : book.dueOn ? `Due ${book.dueOn}` : 'No deadline'}</p></div><Button size="sm" variant="secondary" disabled={busy || !online} onClick={() => void returned(book)}>Mark returned</Button></div>)}</section>
    <details><summary className="cursor-pointer">Recorded lending history</summary><p className="text-sm my-3">The most recent 2,000 lending records are shown here. Your full backup includes all history. Unknown old loan dates stay unknown.</p><ul className="space-y-3">{history.map(loan => <li className="shopping-check text-sm" key={loan.id}><p>{loan.bookId ? <Link className="underline" href={`/library/book/${loan.bookId}`}>{loan.title}</Link> : `${loan.title} (copy removed)`} · {loan.authorName}</p><p>{loan.borrower} · Lent {loan.loanedOn || '(date unknown)'}{loan.dueOn ? ` · Due ${loan.dueOn}` : ''} · {loan.returnedAt ? `Returned ${new Date(loan.returnedAt).toLocaleDateString()}` : loan.bookId ? 'On loan' : 'Historical record; copy no longer in library'}</p></li>)}</ul></details>
  </div>
}
