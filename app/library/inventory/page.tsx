'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { BarcodeScanner } from '@/components/scanner/barcode-scanner'
import { useCacheOwner } from '@/lib/offline/owner'
import { inventoryCounts, type InventoryState } from '@/lib/library/inventory'

export default function InventoryPage() {
  const owner = useCacheOwner(), active = useRef<AbortController | null>(null), pending = useRef<{ key: string; requestId: string } | null>(null), locked = useRef(false)
  const [state, setState] = useState<InventoryState | null>(null), [history, setHistory] = useState<{ id: string; startedAt: string; total: number; seen: number; review: number }[]>([])
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [online, setOnline] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [code, setCode] = useState(''), [search, setSearch] = useState(''), [filter, setFilter] = useState('unchecked'), [limit, setLimit] = useState(50), [scanning, setScanning] = useState(false), [finish, setFinish] = useState(false), [matches, setMatches] = useState<Record<string, string>>({})
  async function load(signal: AbortSignal) {
    const response = await fetch('/api/library/inventory', { cache: 'no-store', signal }); const data = await response.json()
    if (!response.ok) throw new Error(data.message || 'Could not load inventory.')
    if (!signal.aborted) { setState(data.state); setHistory(data.history); pending.current = null }
  }
  useEffect(() => {
    const controller = new AbortController(); active.current = controller; locked.current = false; pending.current = null
    setState(null); setHistory([]); setError(''); setNotice(''); setLoading(true); setBusy(false); setCode(''); setSearch(''); setScanning(false); setFinish(false); setMatches({}); setFilter('unchecked'); setLimit(50)
    if (owner) void load(controller.signal).catch(error => { if (!controller.signal.aborted) setError(error.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) }); else setLoading(false)
    const connection = () => { setOnline(navigator.onLine); if (!navigator.onLine) setScanning(false) }; connection(); window.addEventListener('online', connection); window.addEventListener('offline', connection)
    return () => { controller.abort(); window.removeEventListener('online', connection); window.removeEventListener('offline', connection) }
  }, [owner])
  async function write(body: Record<string, unknown>) {
    const signal = active.current?.signal
    if (locked.current || !owner || !online || signal?.aborted) return
    locked.current = true; setBusy(true); setScanning(false); setError(''); setNotice('')
    const key = JSON.stringify(body); if (pending.current?.key !== key) pending.current = { key, requestId: crypto.randomUUID() }
    try {
      const response = await fetch('/api/library/inventory', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, revision: state?.revision ?? null, requestId: pending.current.requestId }), signal }); const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'This check could not be saved. Refresh before retrying.')
      if (!signal?.aborted) { setState(data.state); pending.current = null; setCode(''); setFinish(false); setNotice(body.action === 'scan' ? 'Scan recorded. Unmatched barcodes appear in Needs review below.' : 'Inventory saved. Your owned collection is unchanged.') }
    } catch (error) { if (!signal?.aborted) setError(error instanceof Error ? error.message : 'Could not save this check.') }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false) } }
  }
  const disabled = busy || loading || !online || !owner, counts = state ? inventoryCounts(state) : null
  const copies = (state?.copies ?? []).filter(copy => (filter === 'all' || (filter === 'seen' ? !!copy.seenAt : !copy.seenAt)) && `${copy.title} ${copy.author} ${copy.location ?? ''}`.toLowerCase().includes(search.toLowerCase()))
  return <div className="max-w-4xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-5">
    <header className="page-heading"><p className="page-kicker">Check your physical collection</p><h1>Inventory audit</h1><p className="page-subtitle">Scan or check the copies you see. Not yet checked never means missing or deleted.</p></header><Link href="/library" className="underline text-sm">Back to library</Link>
    {loading && <p role="status">Loading inventory…</p>}{!online && <p role="status">Reconnect to save checks. No checks are queued automatically.</p>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={disabled} onClick={() => { const signal = active.current?.signal; if (signal) { setLoading(true); setError(''); void load(signal).catch(error => setError(error.message)).finally(() => { if (!signal.aborted) setLoading(false) }) } }}>Refresh inventory</Button>{(!state || state.completedAt) && <Button disabled={disabled} onClick={() => void write({ action: 'start' })}>{state ? 'Start a new audit' : 'Start inventory audit'}</Button>}</div>
    {state && <>
      <section className="shopping-check space-y-3"><h2>{state.completedAt ? 'Completed audit' : 'Audit in progress'}</h2><p>Started {state.startedAt.slice(0, 10)} · {counts!.seen} seen · {counts!.unchecked} not yet checked · {counts!.review} need review</p><p className="text-sm">This is a snapshot of {counts!.total} copies when the audit began. Later additions belong in the next audit. Loan and location labels are from that snapshot. Your collection and reading statuses are never changed by these checks.</p>
      {!state.completedAt && <><form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); void write({ action: 'scan', code }) }}><label className="text-sm flex-1">Printed ISBN<input className="block border rounded-lg p-2 w-full mt-1" value={code} maxLength={40} disabled={disabled} onChange={event => setCode(event.target.value)} /></label><Button disabled={disabled || !code.trim()}>Check barcode</Button><Button type="button" variant="secondary" disabled={disabled} onClick={() => setScanning(value => !value)}>{scanning ? 'Stop camera' : 'Scan with camera'}</Button></form>{scanning && <BarcodeScanner active={scanning} onScan={code => void write({ action: 'scan', code })} />}
      <div>{finish ? <div className="space-y-2"><p>Finish with {counts!.unchecked} copies not yet checked and {counts!.review} review items? All results will be kept. Nothing will be removed.</p><div className="flex gap-3"><Button disabled={disabled} onClick={() => void write({ action: 'finish' })}>Confirm finish</Button><Button variant="secondary" disabled={disabled} onClick={() => setFinish(false)}>Keep checking</Button></div></div> : <button className="text-sm underline" disabled={disabled} onClick={() => setFinish(true)}>Finish audit</button>}</div></>}
      </section>
      {!!state.issues.filter(issue => !issue.resolved).length && <section className="space-y-3"><h2>Needs review</h2><p className="text-sm">These barcodes did not identify one copy in this audit. Select the physical copy you are holding, or leave it unmatched. This does not edit its ISBN or add a book.</p>{state.issues.filter(issue => !issue.resolved).slice(0, 50).map(issue => <div key={issue.id} className="shopping-check space-y-2"><p>Barcode {issue.code} · {issue.candidates.length ? 'More than one possible copy' : 'No exact copy found'}</p>{!state.completedAt && <><label className="block text-sm">Match {issue.code} to an existing copy<select className="block border rounded-lg p-2 max-w-full" value={matches[issue.id] ?? ''} disabled={disabled} onChange={event => setMatches({ ...matches, [issue.id]: event.target.value })}><option value="">Choose a copy</option>{state.copies.filter(copy => copy.bookId).map(copy => <option key={copy.bookId} value={copy.bookId!}>{copy.title} — {copy.author}</option>)}</select></label><div className="flex gap-3"><Button disabled={disabled || !matches[issue.id]} onClick={() => void write({ action: 'resolve', issueId: issue.id, bookId: matches[issue.id] })}>Confirm seen copy</Button><Button variant="secondary" disabled={disabled} onClick={() => void write({ action: 'resolve', issueId: issue.id, bookId: null })}>Leave unmatched</Button></div></>}</div>)}</section>}
      <section className="space-y-3"><div className="flex flex-wrap gap-3"><label className="text-sm">Find in audit<input className="block border rounded-lg p-2" value={search} onChange={event => { setSearch(event.target.value); setLimit(50) }} /></label><label className="text-sm">Show<select className="block border rounded-lg p-2" value={filter} onChange={event => { setFilter(event.target.value); setLimit(50) }}><option value="unchecked">Not yet checked</option><option value="seen">Seen</option><option value="all">All copies</option></select></label></div><p className="text-sm">{copies.length} copies</p>{copies.slice(0, limit).map((copy, index) => <div className="shopping-check flex justify-between items-center gap-3" key={copy.bookId ?? index}><div><p>{copy.title}</p><p className="text-sm">{copy.author}{copy.location ? ` · ${copy.location}` : ''}{copy.loanedTo ? ` · On loan to ${copy.loanedTo}` : ''}</p><p className="text-sm">{copy.seenAt ? `Seen ${copy.seenAt.slice(0, 10)}` : 'Not yet checked'}{!copy.bookId ? ' · Historical copy' : ''}</p></div>{!state.completedAt && copy.bookId && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => void write({ action: 'check', bookId: copy.bookId, seen: !copy.seenAt })}>{copy.seenAt ? 'Undo check' : 'Mark seen'}</Button>}</div>)}{copies.length > limit && <Button variant="secondary" onClick={() => setLimit(value => value + 50)}>Show more copies</Button>}</section>
    </>}
    {!!history.length && <details><summary className="cursor-pointer">Previous audit totals</summary><ul className="text-sm space-y-2 mt-3">{history.map(item => <li key={item.id}>{item.startedAt.slice(0, 10)} · {item.seen} of {item.total} seen · {item.review} review items retained</li>)}</ul><p className="text-sm mt-2">Full audit snapshots are included in your backup.</p></details>}
  </div>
}
