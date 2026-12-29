'use client'
import { useEffect, useState } from 'react'
type Loan = { id: string; borrower: string; loanedOn: string | null; dueOn: string | null; returnedAt: string | null }
export function LoanHistory({ bookId, changedAt }: { bookId: string; changedAt: string }) {
  const [open, setOpen] = useState(false), [rows, setRows] = useState<Loan[]>([]), [error, setError] = useState(''), [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController(); setLoading(true); setError(''); setRows([])
    void fetch(`/api/library/loans?bookId=${encodeURIComponent(bookId)}`, { cache: 'no-store', signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Could not load lending history.'); if (!controller.signal.aborted) setRows(data.history) }).catch(error => { if (!controller.signal.aborted) setError(error.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [bookId, changedAt, open])
  return <details onToggle={event => setOpen(event.currentTarget.open)}><summary className="cursor-pointer text-sm underline">Lending history</summary>{loading && <p role="status">Loading lending history…</p>}{error && <p role="alert">{error}</p>}{!loading && !error && !rows.length && <p className="text-sm mt-2">No lending events recorded yet. Existing loan details are retained when next edited or returned.</p>}<ul className="space-y-2 text-sm mt-2">{rows.map(loan => <li key={loan.id}>{loan.borrower} · Lent {loan.loanedOn || '(date unknown)'}{loan.dueOn ? ` · Due ${loan.dueOn}` : ''} · {loan.returnedAt ? `Returned ${new Date(loan.returnedAt).toLocaleDateString()}` : 'On loan'}</li>)}</ul></details>
}
