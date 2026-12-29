'use client'

import { useEffect, useRef, useState } from 'react'
import { usePreferences } from '@/lib/preferences'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { readingProgress, type ProgressEntry, type ProgressSession } from '@/lib/reading/progress'
import type { PageCountResult } from '@/lib/metadata/page-counts'
import { useBookFormState } from './book-surface-state'
import { isFinishedRead } from '@/lib/reading/dates';
import { readingState } from '@/lib/reading/lifecycle'
import { ReadingTimerSection } from './reading-timer'
import { ReflectionSection } from './reading-reflection'

const localTime = (date = new Date()) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
const displayTime = (value: string) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

export function ReadingTracker({ bookId, status, onChanged, basePath, unit = 'pages' }: { bookId: string; status: string; basePath?: string; unit?: 'pages' | 'minutes'; onChanged: () => Promise<void> }) {
  const { preferences } = usePreferences()
  const [displayUnit, setUnit] = useState<'pages' | 'percent' | null>(null)
  const progressUnit = displayUnit ?? preferences.progressUnit
  const [session, setSession] = useState<ProgressSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const [newRead, setNewRead] = useState(false)
  const [editing, setEditing] = useState<ProgressEntry | null>(null)
  const [page, setPage] = useState('')
  const [total, setTotal] = useState('')
  const [baseline, setBaseline] = useState(status === 'READING' ? '' : '0')
  const [time, setTime] = useState(localTime)
  const [note, setNote] = useState('')
  const [finish, setFinish] = useState(false)
  const [dateDraft, setDateDraft] = useState('')
  const [stateReason, setStateReason] = useState('')
  const pending = useRef({ signature: '', id: '' })
  const totalTouched = useRef(false)
  const savedEditionPages = useRef<number | null>(null)
  const pageSettings = useRef<HTMLDetailsElement>(null)

  const baselineRef = useRef(baseline)
  baselineRef.current = baseline
  const [pageCounts, setPageCounts] = useState<PageCountResult | null>(null)
  const [lookingUpPages, setLookingUpPages] = useState(false)
  const [pageLookupAttempt, setPageLookupAttempt] = useState(0)
  const [browseEditions, setBrowseEditions] = useState(false)
  const [isbnSearch, setIsbnSearch] = useState('')
  const [lookupIsbn, setLookupIsbn] = useState<string | null>(null)
  const [editionOffset, setEditionOffset] = useState(0)
  const pageResultKey = useRef('')
  const initialBaseline = useRef(status === 'READING' ? '' : '0')
  useBookFormState(!loading && (stateReason !== '' || (!!session?.finishedOn && dateDraft !== session.finishedOn) || showForm || newRead || (session ? total !== (session.totalPages?.toString() ?? '') || baseline !== String(session.baselinePage) : totalTouched.current || baseline !== initialBaseline.current)), busy)

  useEffect(() => {
    initialBaseline.current = status === 'READING' ? '' : '0'
    setStateReason('')
    setShowForm(false); setNewRead(false); setEditing(null); setPage(''); setNote(''); setTime(localTime()); setFinish(false); setUnit(null); setNotice('')
    setBrowseEditions(false); setIsbnSearch(''); setLookupIsbn(null); setEditionOffset(0); pageResultKey.current = ''; pending.current = { signature: '', id: '' }
  }, [bookId])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update(); window.addEventListener('online', update); window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  useEffect(() => {
    if (!online) { setLoading(false); return }
    const controller = new AbortController()
    setLoading(true); setError(''); setPageCounts(null)
    ;(async () => {
      try {
        const response = await fetch(`${basePath ?? `/api/books/${bookId}`}/reading`, { cache: 'no-store', signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.message ?? 'Unable to load the reading log.')
        if (!controller.signal.aborted) { totalTouched.current = false; savedEditionPages.current = data.editionPages ?? null; setSession(data.session); setDateDraft(data.session?.finishedOn ?? ''); setTotal((data.session ? data.session.totalPages : data.editionPages)?.toString() ?? ''); setBaseline(data.session?.baselinePage?.toString() ?? (status === 'READING' ? '' : '0')) }
      } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load the reading log.') }
      finally { if (!controller.signal.aborted) setLoading(false) }
    })()
    return () => controller.abort()
  }, [bookId, basePath, reload, online])

  useEffect(() => {
    if (unit === 'minutes' || loading || !online || (!session && savedEditionPages.current !== null && !browseEditions) || (session?.totalPages != null && !browseEditions) || (!session && !['UNREAD', 'READING'].includes(status))) return
    const controller = new AbortController()
    setLookingUpPages(true)
    ;(async () => {
      try {
        const params = new URLSearchParams()
        if (browseEditions) params.set('editions', 'all')
        if (lookupIsbn !== null) params.set('isbn', lookupIsbn)
        if (editionOffset) params.set('offset', String(editionOffset))
        const response = await fetch(`${basePath ?? `/api/books/${bookId}`}/page-count${params.size ? `?${params}` : ''}`, { signal: controller.signal })
        const data: PageCountResult = await response.json()
        if (!response.ok) throw new Error(data.message ?? 'Page count lookup is unavailable. You can still enter a count manually.')
        if (controller.signal.aborted) return
        const key = `${bookId}:${lookupIsbn ?? 'saved'}:${browseEditions}`
        const keepPrevious = editionOffset > 0 || (data.incomplete && pageResultKey.current === key)
        pageResultKey.current = key
        setPageCounts(previous => keepPrevious ? { ...data, options: [...new Map([...(previous?.options ?? []), ...(data.options ?? [])].map(option => [`${option.source}:${option.pages}:${option.isbn ?? ''}:${option.publisher ?? ''}`, option])).values()] } : data)
        // Prefill only an untouched draft for a new session; never change saved settings.
        if (!session && !browseEditions && !totalTouched.current && data.suggested != null && data.suggested >= Number(baselineRef.current || 0)) setTotal(String(data.suggested))
      } catch (error) {
        if (!controller.signal.aborted) setPageCounts(previous => ({ suggested: null, options: pageResultKey.current === `${bookId}:${lookupIsbn ?? 'saved'}:${browseEditions}` ? previous?.options ?? [] : [], nextOffset: editionOffset || null, message: error instanceof Error ? error.message : 'Page count lookup is unavailable. Enter it manually or try again.', warnings: [] }))
      } finally { if (!controller.signal.aborted) setLookingUpPages(false) }
    })()
    return () => controller.abort()
  }, [bookId, basePath, unit, loading, online, status, session?.id, session?.totalPages, pageLookupAttempt, browseEditions, lookupIsbn, editionOffset])

  const setDraftTotal = (value: string) => { totalTouched.current = true; setTotal(value) }
  const chooseEdition = () => { setBrowseEditions(true); setEditionOffset(0); setPageLookupAttempt(value => value + 1) }
  const searchEdition = () => { if (busy || lookingUpPages) return; setLookupIsbn(isbnSearch.trim()); setEditionOffset(0); setPageLookupAttempt(value => value + 1) }
  const pageCountHelp = unit === 'minutes' ? <p className="text-xs">Enter this audiobook’s total duration in whole minutes. Listening minutes are kept separate from page statistics.</p> : session?.totalPages != null && !browseEditions ? <button type="button" disabled={busy} className="text-xs text-blue-600 underline" onClick={chooseEdition}>Choose another edition</button> : <div className="text-xs text-gray-500 space-y-2">
    {browseEditions && <div className="space-y-2"><Input label="Edition ISBN (optional)" placeholder="e.g. 978-0593513651" maxLength={32} value={isbnSearch} onChange={event => setIsbnSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); searchEdition() } }} /><button type="button" disabled={busy || lookingUpPages} className="text-blue-600 underline" onClick={searchEdition}>Search edition ISBN</button><p>Search your copy’s ISBN, or leave it blank to browse by title. This won’t change the ISBN saved on your book.</p></div>}
    {lookingUpPages && <p role="status">Looking up edition page counts…</p>}
    {pageCounts && <>
      <p>{pageCounts.message}</p>
      {pageCounts.warnings?.map(warning => <p key={warning} className="text-amber-700">{warning}</p>)}
      {!!pageCounts.options?.length && <ul className="max-h-64 overflow-y-auto space-y-3">{pageCounts.options.map((option, index) => <li key={index} className="flex flex-wrap items-baseline gap-x-2"><button type="button" className="text-blue-600 underline" disabled={busy || lookingUpPages} onClick={() => setDraftTotal(String(option.pages))}>Use {option.pages} pages</button>{' '}<span>{option.title} · {option.source}{option.exactIsbn ? ' · ISBN match' : ' · Edition suggestion'}{option.publisher ? ` · ${option.publisher}` : ''}{option.year ? ` · ${option.year}` : ''}{option.isbn ? ` · ISBN ${option.isbn}` : ''}</span></li>)}</ul>}
      {pageCounts.nextOffset != null && <button type="button" className="text-blue-600 underline" disabled={busy || lookingUpPages} onClick={() => { setEditionOffset(pageCounts.nextOffset!); setPageLookupAttempt(value => value + 1) }}>Load more editions</button>}
      <p>Suggestions are saved only when you start reading or save page settings. You can always edit the count.</p>
      {!browseEditions && <button type="button" className="text-blue-600 underline mr-3" disabled={busy} onClick={chooseEdition}>Find other editions</button>}
      <button type="button" className="text-blue-600 underline" disabled={busy} onClick={() => setPageLookupAttempt(value => value + 1)}>Retry page count lookup</button>
    </>}
    {browseEditions && session?.totalPages != null && <button type="button" className="block mt-3 text-blue-600 underline" disabled={busy} onClick={() => { setDraftTotal(String(session.totalPages)); setBrowseEditions(false); setEditionOffset(0); setLookupIsbn(null); setIsbnSearch('') }}>Keep current edition</button>}
  </div>

  const completed = isFinishedRead(session)
  const progress = session ? readingProgress(session) : null
  const save = async (body: Record<string, unknown>) => {
    if (!online || busy) return
    if (body.action === 'start' || body.action === 'settings') totalTouched.current = true
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch(`${basePath ?? `/api/books/${bookId}`}/reading`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message ?? 'Unable to save reading progress.')
      setSession(data.session); setDateDraft(data.session?.finishedOn ?? ''); setTotal(data.session.totalPages?.toString() ?? ''); setBaseline(String(data.session.baselinePage)); setShowForm(false); setNewRead(false); setBrowseEditions(false); setEditing(null); setPage(''); setTime(localTime()); setFinish(false); setNote(''); pending.current = { signature: '', id: '' }
      setNotice('Reading log saved.')
      setStateReason('')
      setEditionOffset(0); setLookupIsbn(null); setIsbnSearch('')
      try { await onChanged() } catch { setNotice('Reading log saved. The library could not refresh; reload it to see the latest summary.') }
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to save reading progress. Your entry is still in the form.') }
    finally { setBusy(false) }
  }
  const beginLog = (complete = false, entry?: ProgressEntry) => {
    const currentPage = entry?.page ?? progress?.currentPage ?? 0; setPage(String(progressUnit === 'percent' && session?.totalPages ? Number((currentPage / session.totalPages * 100).toFixed(6)) : currentPage)); setTime(entry ? localTime(new Date(entry.occurredAt)) : localTime()); setNote(entry?.note ?? ''); setFinish(complete); setEditing(entry ?? null); setShowForm(true)
  }
  const submitLog = () => {
    if (!session) return
    const enteredPage = progressUnit === 'percent' && session.totalPages ? Math.round(Number(page) * session.totalPages / 100) : Number(page)
    const body = { sessionId: session.id, version: session.version, page: enteredPage, occurredAt: new Date(time).toISOString(), note }
    if (editing) { void save({ ...body, action: 'edit', entryId: editing.id }); return }
    const signature = JSON.stringify({ ...body, finish })
    if (pending.current.signature !== signature) pending.current = { signature, id: crypto.randomUUID() }
    void save({ ...body, action: 'log', finish, requestId: pending.current.id })
  }

  if (!online) return <p className="text-sm text-amber-700">Reading logs need a connection. Your cached library remains available.</p>
  if (loading) return <p role="status" className="text-sm text-gray-500">Loading reading progress…</p>
  return <section aria-label="Book reading progress" className="space-y-3">
    {error && <div role="alert" className="text-sm text-red-600">{error} <button type="button" className="underline" disabled={busy} onClick={() => { setShowForm(false); setReload(value => value + 1) }}>Refresh reading log</button></div>}
    {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
    {session && progress && <>
      {unit === 'pages' && !session.finishedOn && <ReadingTimerSection key={session.id} sessionId={session.id} page={progress.currentPage} total={session.totalPages} active={!completed && readingState(session.stateEvents) === 'READING'} />}
      {!session.finishedOn && <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm"><strong>{unit === 'minutes' ? 'Minute' : 'Page'} {progress.currentPage}{session.totalPages ? ` of ${session.totalPages}` : ''}</strong>{progress.percent !== null && <span>{progress.percent}%</span>}<span>{progress.pagesLogged} {unit} logged since your starting point</span></div>
      {session.totalPages ? <progress aria-label={unit === 'minutes' ? 'Audiobook listening progress' : 'Book page progress'} className="book-page-progress w-full h-3" value={progress.currentPage} max={session.totalPages} /> : <div className="space-y-2">
        <div aria-hidden="true" className="h-3 rounded-full bg-gray-200 dark:bg-gray-700" />
        <p className="text-sm text-gray-600 dark:text-gray-400">Add your edition’s total {unit === 'minutes' ? 'duration' : 'page count'} to show the progress bar and percentage. Your logged progress is already saved.</p>
        <button type="button" className="text-sm text-blue-600 underline" onClick={() => { if (pageSettings.current) { pageSettings.current.open = true; pageSettings.current.querySelectorAll<HTMLInputElement>('input[type="number"]')[1]?.focus(); pageSettings.current.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }) } }}>Set {unit === 'minutes' ? 'duration' : 'page count'}</button>
      </div>}
      <p className="text-xs text-gray-500">{progress.lastLog ? `Last update: ${displayTime(progress.lastLog.occurredAt)}` : `Starting point: ${unit === 'minutes' ? 'minute' : 'page'} ${session.baselinePage} · ${displayTime(session.trackedAt)}`}</p>
      </>}
      {session.finishedOn && <div className="space-y-3"><p className="text-sm">Finished on {session.finishedOn} (calendar date only). No stopping-point history was supplied; progress is not estimated.</p><details><summary className="cursor-pointer text-sm">Correct imported finish date</summary><form className="space-y-2 mt-2" onSubmit={event => { event.preventDefault(); void save({ action: 'date', sessionId: session.id, version: session.version, finishedOn: dateDraft }) }}><Input label="Recorded finish date" type="date" min="1900-01-01" max="9999-12-31" required value={dateDraft} onChange={event => setDateDraft(event.target.value)} /><Button type="submit" size="sm" disabled={busy}>Save finish date correction</Button></form></details></div>}
      {session.finishedAt && <p className="text-sm text-green-700">Finished {displayTime(session.finishedAt)}</p>}
      {completed && <ReflectionSection key={session.id} label={session.finishedOn ? 'Your overall rating & reflection (optional)' : 'Rate or reflect on this read (optional)'} bookId={bookId} basePath={basePath} onSaved={onChanged} />}
      {!completed && <div className="space-y-3">
        {readingState(session.stateEvents) === 'READING' ? <>
          {!showForm && <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={() => beginLog()}>Log progress</Button><Button size="sm" variant="secondary" disabled={busy} onClick={() => beginLog(true)}>Finish book</Button></div>}
          <details><summary className="text-sm cursor-pointer">Pause or stop this read</summary><div className="space-y-3 pt-3"><Input label="Reason (optional, private)" value={stateReason} maxLength={1000} onChange={event => setStateReason(event.target.value)} /><p className="text-xs text-gray-500">Your record and logged progress are kept. Stopping does not count as finishing.</p><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={busy || showForm} onClick={() => save({ action: 'state', sessionId: session.id, version: session.version, state: 'PAUSED', reason: stateReason })}>Pause reading</Button><Button size="sm" variant="secondary" disabled={busy || showForm} onClick={() => save({ action: 'state', sessionId: session.id, version: session.version, state: 'DNF', reason: stateReason })}>Did not finish</Button></div></div></details>
        </> : <div className="space-y-2"><p>{readingState(session.stateEvents) === 'PAUSED' ? 'This read is paused.' : 'You stopped this read without finishing.'} Your progress is saved.</p><Button size="sm" disabled={busy} onClick={() => save({ action: 'state', sessionId: session.id, version: session.version, state: 'READING' })}>Resume reading</Button></div>}
      </div>}
      {showForm && <form className="border rounded-lg p-3 space-y-3" onSubmit={event => { event.preventDefault(); submitLog() }}>
        <div className="grid sm:grid-cols-2 gap-3"><div>{session.totalPages && <label className="block text-sm mb-2">Progress entry <select aria-label="Progress entry unit" value={progressUnit} disabled={busy} onChange={event => { const next = event.target.value as 'pages' | 'percent'; if (page) setPage(String(next === 'percent' ? Number((Number(page) / session.totalPages! * 100).toFixed(6)) : Math.round(Number(page) * session.totalPages! / 100))); setUnit(next); }}><option value="pages">{unit === 'minutes' ? 'Minutes' : 'Pages'}</option><option value="percent">Percentage</option></select></label>}<Input label={progressUnit === 'percent' && session.totalPages ? 'Percent read' : unit === 'minutes' ? 'Stopped at minute' : 'Stopped on page'} type="number" required step={progressUnit === 'percent' && session.totalPages ? 'any' : 1} min={progressUnit === 'percent' && session.totalPages ? Number((session.baselinePage / session.totalPages * 100).toFixed(6)) : session.baselinePage} max={progressUnit === 'percent' && session.totalPages ? 100 : session.totalPages ?? 1000000} value={page} onChange={event => setPage(event.target.value)} />{progressUnit === 'percent' && session.totalPages && <p className="text-xs text-gray-500">Saved as {unit === 'minutes' ? 'minute' : 'page'} {Math.round(Number(page) * session.totalPages / 100)} of {session.totalPages}.</p>}</div><Input label="Time stopped" type="datetime-local" required value={time} onChange={event => setTime(event.target.value)} /></div>
        <Input label="Reading note (optional)" maxLength={2000} value={note} onChange={event => setNote(event.target.value)} />
        {!editing && <label className="flex gap-2 text-sm items-center"><input type="checkbox" checked={finish} onChange={event => setFinish(event.target.checked)} />I finished this book</label>}
        <div className="flex gap-2"><Button size="sm" disabled={busy} type="submit">{editing ? 'Save correction' : finish ? 'Save completion' : 'Save progress'}</Button><Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { setShowForm(false); setEditing(null) }}>Cancel</Button></div>
      </form>}
      <details className="text-sm"><summary className="cursor-pointer font-medium">Reading history ({session.logs.length} entries)</summary>
        {!!session.stateEvents?.length && <ul className="text-sm space-y-1 mt-3">{session.stateEvents.map((event, index) => <li key={index}>{event.state === 'PAUSED' ? 'Paused' : event.state === 'DNF' ? 'Stopped without finishing' : 'Resumed'} · {displayTime(event.occurredAt)}{event.reason && <p className="text-gray-500 break-words">{event.reason}</p>}</li>)}</ul>}
        {!session.logs.length && <p className="text-gray-500 mt-2">{session.finishedOn ? 'Only the imported finish date is recorded; no page history was supplied.' : 'Your starting page is a baseline. Log your next stopping point to begin recording pages.'}</p>}
        <ol className="mt-3 space-y-3 max-h-72 overflow-y-auto">{[...session.logs].reverse().slice(0, 30).map(entry => <li key={entry.id} className="border-b pb-2"><div>{unit === 'minutes' ? 'Minute' : 'Page'} {entry.page} · {displayTime(entry.occurredAt)}{entry.isCompletion && ' · Finished'}</div>{entry.note && <p className="text-gray-500 break-words">{entry.note}</p>}<div className="flex flex-wrap gap-3 mt-1"><button disabled={busy} className="text-blue-600" onClick={() => beginLog(false, entry)}>Correct entry</button><button disabled={busy} className="text-red-600" onClick={() => save({ action: 'delete', sessionId: session.id, version: session.version, entryId: entry.id })}>{entry.isCompletion ? 'Remove completion and reopen book' : 'Remove entry'}</button></div></li>)}</ol>
        {session.logs.length > 30 && <p>Showing the latest 30 entries. All entries are retained.</p>}
      </details>
      <details ref={pageSettings} className="text-sm"><summary className="cursor-pointer">{unit === 'minutes' ? 'Listening settings' : 'Page settings'}</summary><form className="space-y-3 mt-3" onSubmit={event => { event.preventDefault(); void save({ action: 'settings', sessionId: session.id, version: session.version, baselinePage: Number(baseline), totalPages: total ? Number(total) : null }) }}><div className="grid sm:grid-cols-2 gap-3"><Input label={unit === 'minutes' ? 'Starting minute' : 'Starting page'} type="number" required min={0} max={1000000} value={baseline} onChange={event => setBaseline(event.target.value)} /><Input label={unit === 'minutes' ? 'Total minutes (optional)' : 'Total pages (optional)'} type="number" min={1} max={1000000} value={total} onChange={event => setDraftTotal(event.target.value)} /></div>{pageCountHelp}<p className="text-xs text-gray-500">{unit === 'minutes' ? 'Use the duration of this audiobook edition. Listening minutes never count as pages.' : 'Use the page count of this edition. Edition suggestions need your confirmation. Pages before the starting point are excluded from future page statistics.'}</p><Button size="sm" disabled={busy} type="submit">Save {unit === 'minutes' ? 'listening' : 'page'} settings</Button></form></details>
    </>}
    {(!session || (completed && newRead)) && !error && ['UNREAD', 'READING'].includes(status) && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save({ action: 'start', page: Number(baseline), totalPages: total ? Number(total) : null }) }}>
      <p className="text-sm text-gray-600 dark:text-gray-400">{status === 'READING' ? `Already reading this book? Set your current ${unit === 'minutes' ? 'minute' : 'page'} as a starting point. Earlier reading will not be estimated.` : `Start tracking this unread book. Leave the starting ${unit === 'minutes' ? 'minute' : 'page'} at 0 to record a new read from the beginning.`}</p>
      <div className="grid sm:grid-cols-2 gap-3"><Input label={unit === 'minutes' ? 'Starting minute' : 'Starting page'} type="number" required min={0} max={1000000} value={baseline} onChange={event => setBaseline(event.target.value)} /><Input label={unit === 'minutes' ? 'Total minutes (optional)' : 'Total pages (optional)'} type="number" min={1} max={1000000} value={total} onChange={event => setDraftTotal(event.target.value)} /></div>
      {pageCountHelp}
      <p className="text-xs text-gray-500">Save a total {unit === 'minutes' ? 'duration' : 'page count'} to show your progress bar. You can leave it blank and add it later in settings.</p>
      <Button size="sm" disabled={busy} type="submit">{status === 'READING' ? 'Set starting point' : 'Start reading'}</Button>
    </form>}
    {!session && !error && !['UNREAD', 'READING'].includes(status) && <p className="text-sm text-gray-500">{status === 'READ' ? 'This book is already marked Read. Its historical completion date remains unknown; it is not added to dated reading statistics.' : 'Mark this book Unread or Currently Reading to begin tracking.'}</p>}
    {completed && !newRead && ['UNREAD', 'READING'].includes(status) && <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setBaseline('0'); setNewRead(true) }}>Start a new reading session</Button>}
  </section>
}
