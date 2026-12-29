'use client'
import { useEffect, useRef, useState } from 'react'
import { useCacheOwner } from '@/lib/offline/owner'
import { Button } from '@/components/ui/button'
import { finishEstimate, type TimeEntry } from '@/lib/reading/timer'
import { useForegroundTimer } from '@/lib/reading/use-foreground-timer'
import { useBookFormState } from './book-surface-state'
export function ReadingTimerSection(props: { sessionId: string; page: number; total: number | null; active: boolean }) {
  const [opened, setOpened] = useState(false)
  return <details onToggle={event => { if (event.currentTarget.open) setOpened(true) }}><summary className="cursor-pointer text-sm underline">Optional reading timer</summary>{opened && <ReadingTimer {...props} />}</details>
}
function ReadingTimer({ sessionId, page, total, active }: { sessionId: string; page: number; total: number | null; active: boolean }) {
  const owner = useCacheOwner(), timer = useForegroundTimer(owner, sessionId, page), [entries, setEntries] = useState<TimeEntry[]>([]), [end, setEnd] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState(''), [online, setOnline] = useState(true), [reload, setReload] = useState(0)
  const [edit, setEdit] = useState<TimeEntry | null>(null), [seconds, setSeconds] = useState(''), [remove, setRemove] = useState<string | null>(null)
  const life = useRef<AbortController | null>(null), locked = useRef(false)
  useBookFormState(timer.running || !!timer.draft?.ms || edit !== null, busy)
  useEffect(() => { if (!active) timer.pause() }, [active])
  useEffect(() => {
    const controller = new AbortController(); life.current = controller; locked.current = false; setLoading(true); setError(''); setBusy(false)
    void fetch(`/api/reading/time?sessionId=${sessionId}`, { cache: 'no-store', signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Could not load reading time.'); if (!controller.signal.aborted) setEntries(data.entries) }).catch(error => { if (!controller.signal.aborted) setError(error.message) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    const connection = () => setOnline(navigator.onLine); connection(); window.addEventListener('online', connection); window.addEventListener('offline', connection)
    return () => { controller.abort(); window.removeEventListener('online', connection); window.removeEventListener('offline', connection) }
  }, [sessionId, owner, reload])
  async function save(input: unknown) {
    const signal = life.current?.signal
    if (locked.current || !online || signal?.aborted) return
    locked.current = true; setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/reading/time', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, input }), signal }); const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not save this interval.')
      if (!signal?.aborted) { if ((input as { action: string }).action === 'create') { timer.discard(); setEnd('') } setEdit(null); setSeconds(''); setRemove(null); setNotice('Reading time saved. Stopping-point page logs are unchanged.'); setReload(value => value + 1) }
    } catch (error) { if (!signal?.aborted) setError(error instanceof Error ? error.message : 'Could not save reading time.') }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false) } }
  }
  const estimate = finishEstimate(entries, total === null ? null : Math.max(0, total - page)), disabled = busy || loading || !online
  return <section className="space-y-3 mt-3">
    <p className="text-sm">Counts measured foreground time only. Hiding, leaving or disconnecting pauses it. Reopening restores an unsaved draft paused; it never counts the time away. Suspended gaps over two seconds are excluded. Drafts stay in this browser tab until saved or discarded.</p>
    {timer.storageError && <p role="alert">This browser cannot keep the draft between visits. Save it before leaving.</p>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{!online && <p>Timer paused. Reconnect to resume or save.</p>}
    <p className="font-medium" aria-live="off">Measured: {Math.floor((timer.draft?.ms ?? 0) / 60000)} min {Math.floor((timer.draft?.ms ?? 0) / 1000) % 60} sec{timer.running ? ' · Running' : ' · Paused'}</p>
    <div className="flex flex-wrap gap-3">{timer.running ? <Button type="button" variant="secondary" onClick={timer.pause}>Pause timer</Button> : <Button type="button" variant="secondary" disabled={disabled || !active} onClick={timer.start}>{timer.draft ? 'Resume timer' : 'Start timer'}</Button>}{timer.draft && !timer.running && <><Button type="button" variant="secondary" disabled={busy} onClick={() => { timer.discard(); setEnd(''); setNotice('Unsaved timer draft discarded.') }}>Discard timer draft</Button></>}</div>
    {timer.draft && !timer.running && <><label className="block text-sm">Ending page (optional, for pace estimate)<input type="number" className="block border rounded-lg p-2" min={timer.draft.startPage ?? 0} max={total ?? 1000000} value={end} disabled={disabled} onChange={event => setEnd(event.target.value)} /></label><p className="text-sm">Starting page: {timer.draft.startPage ?? 'Unknown'}. This pair describes the timed interval; save actual reading progress separately.</p><Button type="button" disabled={disabled || timer.draft.ms < 1000} onClick={() => void save({ action: 'create', requestId: timer.draft!.id, seconds: Math.floor(timer.draft!.ms / 1000), beganAt: timer.draft!.beganAt, endedAt: timer.draft!.endedAt, startPage: end ? timer.draft!.startPage : null, endPage: end ? Number(end) : null })}>Save measured interval</Button></>}
    <p className="text-sm">Saved time: {Math.round(entries.reduce((sum, entry) => sum + entry.seconds, 0) / 60)} minutes.</p>
    {estimate ? <p className="text-sm">About {estimate.minutes} minutes remaining, based on {estimate.intervals} measured intervals in this read ({estimate.pagesPerHour} pages/hour). This is an estimate, not a deadline.</p> : <p className="text-sm">A finish estimate needs at least three measured page-paired intervals, 20 minutes and 20 pages in this read. Corrected durations are excluded from pace estimates.</p>}
    <details><summary className="cursor-pointer text-sm">Review saved intervals</summary><ul className="space-y-3 mt-3">{entries.map(entry => <li key={entry.id} className="border rounded-lg p-3 text-sm space-y-2"><p>{new Date(entry.beganAt).toLocaleString()} · {entry.seconds} seconds · {entry.source === 'manual' ? 'Manually corrected' : 'Measured'}{entry.startPage !== null ? ` · Pages ${entry.startPage}–${entry.endPage}` : ''}</p>{edit?.id === entry.id ? <><label className="block">Correct duration (seconds)<input className="block border rounded-lg p-2" type="number" min={1} max={28800} value={seconds} disabled={disabled} onChange={event => setSeconds(event.target.value)} /></label><div className="flex gap-3"><Button type="button" size="sm" disabled={disabled || !seconds} onClick={() => void save({ action: 'edit', id: entry.id, version: entry.version, seconds: Number(seconds), startPage: entry.startPage, endPage: entry.endPage })}>Save duration correction</Button><Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => { setEdit(null); setSeconds('') }}>Cancel correction</Button></div></> : <div className="flex flex-wrap gap-3"><button type="button" className="underline" disabled={disabled || timer.running || !!timer.draft} onClick={() => { setEdit(entry); setSeconds(String(entry.seconds)) }}>Correct duration</button>{remove === entry.id ? <><button type="button" className="underline" disabled={disabled} onClick={() => void save({ action: 'remove', id: entry.id, version: entry.version })}>Confirm remove interval</button><button type="button" className="underline" onClick={() => setRemove(null)}>Keep interval</button></> : <button type="button" className="underline" disabled={disabled || timer.running || !!timer.draft} onClick={() => setRemove(entry.id)}>Remove interval</button>}</div>}</li>)}</ul></details>
  </section>
}
