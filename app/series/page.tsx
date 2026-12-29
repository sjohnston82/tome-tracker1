'use client'
import { SearchInput } from '@/components/ui/search-input';
import { bookSearchSuggestions } from '@/lib/books/search-suggestions';

import Link from 'next/link'
import { useUndo } from '@/components/library/undo-provider'
import { useCallback, useEffect, useRef, useState } from 'react'
import { checklistStats, isSeriesFullyOwned, ownedEditions, type ChecklistEntry, type ChecklistSeries } from '@/lib/series/checklist'
import { Button } from '@/components/ui/button'
import { isSeriesVisible } from '@/lib/series/shelf-preference'
import { OwnershipReview } from '@/components/series/ownership-review'
import { SeriesShelves } from '@/components/series/series-shelves'
import { Input } from '@/components/ui/input'
import { ActionMenu } from '@/components/ui/action-menu'
import { EditorDialog } from '@/components/ui/editor-dialog'

const statuses = { UNKNOWN: 'Unknown', UNREAD: 'Unread', READING: 'Currently reading', PAUSED: 'Paused', DNF: 'Did not finish', READ: 'Read' }
type ImportReport = { ready: boolean; applied?: boolean; reconciled?: boolean; actualOwned?: number; actualStatuses?: Record<string, number>; summary: { sourceOwned: number; newOwned: number; existingOwned: number; series: number; entries: number; expectedStatuses: Record<string, number> }; issues: { code: string; message: string; title?: string; sourceKey: string; blocking?: boolean }[] }
type Candidate = { openLibraryId: string; title: string; authors: string[]; publicationYear: number | null; sourceUrl: string }

async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json', 'X-Undo': 'on' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
  const data = await response.json()
  if (!response.ok && !(response.status === 409 && typeof data.ready === 'boolean')) throw new Error(data.message ?? 'Unable to save changes. Please try again.')
  return data as T
}

export default function SeriesPage() {
  const { offerUndo } = useUndo();
  const [series, setSeries] = useState<ChecklistSeries[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [showUnowned, setShowUnowned] = useState(false)
  const [hideFullyOwned, setHideFullyOwned] = useState(false)
  const [managing, setManaging] = useState(false)
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [reviewBusy, setReviewBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [newName, setNewName] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newAuthor, setNewAuthor] = useState('')
  const [existingWorkId, setExistingWorkId] = useState('')
  const [newPosition, setNewPosition] = useState('')
  const [newType, setNewType] = useState('MAIN')
  const [editing, setEditing] = useState<ChecklistEntry | null>(null)
  const [edit, setEdit] = useState({ title: '', author: '', year: '', position: '', type: 'MAIN', confirmed: false })
  const [reviewWorkId, setReviewWorkId] = useState<string | null>(null)
  const [lookup, setLookup] = useState<{ message: string; candidates: Candidate[] } | null>(null)
  const [manifest, setManifest] = useState<unknown>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [online, setOnline] = useState(true)
  const linkedReviewOpened = useRef(false)
  useEffect(() => {
    if (loading || linkedReviewOpened.current) return
    linkedReviewOpened.current = true
    const params = new URLSearchParams(window.location.search)
    const linked = series.find(item => item.id === params.get('series') || item.sourceSeriesIds?.includes(params.get('series') ?? ''))
    if (linked) setSelected(linked.id)
    if (params.get('import') === '1') setShowImport(true)
  }, [loading, series])

  const reload = useCallback(async () => {
    const data = await request<{ series: ChecklistSeries[] }>('/api/series')
    setSeries(data.series)
    setSelected(current => data.series.some(s => s.id === current) ? current : null)
  }, [])
  useEffect(() => {
    let active = true
    const updateOnline = () => setOnline(navigator.onLine)
    updateOnline()
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    reload()
      .catch(e => { if (active) setError(e.message) }).finally(() => { if (active) setLoading(false) })
    request<{ import: { report: ImportReport } | null }>('/api/collection-import').then(data => { if (active && data.import) setReport(data.import.report) }).catch(() => {})
    return () => { active = false; window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline) }
  }, [reload])

  const perform = async (operation: () => Promise<unknown>, message: string) => {
    if (busy || reviewBusy || !online) return
    setBusy(true); setError(''); setNotice('')
    try { const result = await operation() as { undo?: { token: string; expiresAt: string } } | undefined; if (result?.undo) offerUndo(result.undo, message); await reload(); setNotice(message) } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save changes') } finally { setBusy(false) }
  }
  const current = series.find(s => s.id === selected)
  const visibleSeries = series.filter(s => isSeriesVisible(s, { showUnowned, selected }) && (!hideFullyOwned || !isSeriesFullyOwned(s)) && (s.name.toLowerCase().includes(search.toLowerCase()) || s.entries.some(e => e.work.title.toLowerCase().includes(search.toLowerCase()) || e.work.authorName.toLowerCase().includes(search.toLowerCase()))))
  const ownershipSuggestions = [...new Map(series.flatMap(item => item.entries.flatMap(entry => (entry.ownershipLinks ?? []).filter(link => link.source === 'match').map(link => [`${entry.work.id}:${link.bookId}`, { seriesId: item.id, workId: entry.work.id }] as const)))).values()]
  const stats = current ? checklistStats(current) : null
  const entries = current?.entries.filter(entry => {
    const editions = ownedEditions(entry)
    return filter === 'all' || (filter === 'missing' && !editions.length) || (filter === 'owned' && !!editions.length) || (filter === 'unread' && editions.some(b => b.readingStatus === 'UNREAD')) || (filter === 'reading' && editions.some(b => b.readingStatus === 'READING')) || (filter === 'review' && !entry.isConfirmed) || (filter === 'ownership' && !!entry.ownershipLinks?.some(link => link.source === 'match'))
  }) ?? []
  const works = [...new Map(series.flatMap(s => s.entries.map(e => [e.work.id, e.work] as const))).values()]
  const startEdit = (entry: ChecklistEntry) => {
    setEditing(entry); setLookup(null)
    setEdit({ title: entry.work.title, author: entry.work.authorName, year: entry.work.publicationYear?.toString() ?? '', position: entry.position?.toString() ?? '', type: entry.entryType, confirmed: entry.isConfirmed })
  }

  const resetChecklist = () => {
    setFilter('all'); setEditing(null); setLookup(null); setReviewWorkId(null)
    setNewTitle(''); setNewAuthor(''); setExistingWorkId(''); setNewPosition(''); setNewType('MAIN')
    setError(''); setNotice('')
  }
  const chooseSeries = (id: string) => { resetChecklist(); setManaging(false); setSelected(selected === id ? null : id) }
  const openManagement = (id: string) => { resetChecklist(); setSelected(id); setManaging(true) }
  const closeManagement = () => { setManaging(false); resetChecklist() }
  const managementDirty = !!editing || !!newTitle || !!newAuthor || !!existingWorkId || !!newPosition || newType !== 'MAIN'
  const renderChecklist = (manage: boolean) => {
    if (!current) return null
    return <>
          <label className="text-sm font-medium">{manage ? 'Filter entries' : 'Show'} <select className="border rounded-lg px-3 py-2 ml-2 bg-white dark:bg-gray-900" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All entries</option><option value="owned">Owned</option><option value="missing">Missing</option><option value="unread">Unread</option><option value="reading">Currently reading</option><option value="review">Order to review</option><option value="ownership">Ownership matches to review</option></select></label>
          <ol className="mt-4 space-y-3">{entries.map(entry => {
            const editions = ownedEditions(entry)
            const year = entry.work.publicationYear
            return <li key={entry.id} className="border rounded-xl p-4 sm:p-5 bg-white dark:bg-gray-900">
              <div className="flex items-start gap-4"><span className="min-w-10 text-center rounded-lg bg-gray-100 dark:bg-gray-800 p-2 text-sm font-semibold">{entry.position ?? '?'}</span>
                <div className="flex-1 min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-lg">{entry.work.title}</h3><span className={`text-xs rounded-full px-2 py-1 ${editions.length ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}`}>{editions.length ? 'Owned' : 'Missing'}</span>{year === new Date().getFullYear() && <span className="text-xs text-blue-600">Published this year</span>}{year !== null && year > new Date().getFullYear() && <span className="text-xs text-amber-700">Future date · verify release</span>}</div>
                  <p className="text-sm text-gray-500 mt-1">{entry.work.authorName} · {year ?? 'Year unknown'} · {entry.entryType.toLowerCase()}{!entry.isConfirmed && ' · Order unconfirmed'}{entry.positionSource && <> · <a className="text-blue-600 underline" href={entry.positionSource} target="_blank" rel="noreferrer">Order reference</a></>}</p>
                  <div className="mt-3 space-y-2">{editions.map(book => <div key={book.id} className="flex flex-wrap items-center gap-3 text-sm"><Link className="text-blue-600 hover:underline" href={`/library/book/${book.id}`}>{book.title}</Link>{manage ? <select aria-label={`Reading status for ${book.title}`} className="border rounded-lg px-2 py-1 bg-white dark:bg-gray-900" disabled={busy || reviewBusy || !online} value={book.readingStatus} onChange={e => perform(() => request(`/api/books/${book.id}`, 'PATCH', { readingStatus: e.target.value }), 'Reading status updated.')}>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select> : <span>{statuses[book.readingStatus as keyof typeof statuses] ?? 'Unknown'}</span>}</div>)}</div>
                </div>{manage && <button className="text-blue-600 text-sm hover:underline shrink-0" disabled={busy || reviewBusy || !online} onClick={() => startEdit(entry)}>Edit</button>}
              </div>
              {entry.ownershipLinks?.some(link => link.source === 'match') && <p className="text-xs text-amber-700 mt-2">Ownership includes an unconfirmed library match.</p>}
              {manage && <OwnershipReview onBusyChange={setReviewBusy} workId={entry.work.id} title={entry.work.title} open={reviewWorkId === entry.work.id} onToggle={() => setReviewWorkId(reviewWorkId === entry.work.id ? null : entry.work.id)} disabled={busy || reviewBusy || !online} onSaved={async () => { await reload(); setNotice('Ownership updated. Physical books and reading history are unchanged.') }} />}
              {manage && editing?.id === entry.id && <form className="border-t mt-4 pt-4 space-y-3" onSubmit={e => {
                e.preventDefault()
                perform(async () => {
                  await request(`/api/works/${entry.work.id}`, 'PATCH', { title: edit.title, authorName: edit.author, publicationYear: edit.year ? Number(edit.year) : null })
                  await request(`/api/series/${entry.seriesId ?? current.id}/entries/${entry.id}`, 'PATCH', { position: edit.position ? Number(edit.position) : null, entryType: edit.type, isConfirmed: edit.confirmed })
                  setEditing(null)
                }, 'Corrections saved.')
              }}>
                <div className="grid sm:grid-cols-2 gap-3"><Input label="Work title" required value={edit.title} onChange={e => setEdit(v => ({ ...v, title: e.target.value }))} /><Input label="Author" required value={edit.author} onChange={e => setEdit(v => ({ ...v, author: e.target.value }))} /><Input label="Original publication year" type="number" min="1" max="9999" value={edit.year} onChange={e => setEdit(v => ({ ...v, year: e.target.value }))} /><Input label="Series position" type="number" min="0" max="99999.999" step="0.001" value={edit.position} onChange={e => setEdit(v => ({ ...v, position: e.target.value }))} /></div>
                <label className="block text-sm">Entry type <select className="border rounded p-2 ml-2 bg-white dark:bg-gray-900" value={edit.type} onChange={e => setEdit(v => ({ ...v, type: e.target.value }))}>{['MAIN', 'PREQUEL', 'NOVELLA', 'COMPANION', 'OTHER'].map(type => <option key={type}>{type}</option>)}</select></label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.confirmed} onChange={e => setEdit(v => ({ ...v, confirmed: e.target.checked }))} />I have verified this series position and entry type</label>
                <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy || reviewBusy || !online} type="submit">Save corrections</Button><Button size="sm" variant="secondary" type="button" onClick={() => setEditing(null)}>Cancel</Button><Button size="sm" variant="secondary" type="button" disabled={busy || reviewBusy || !online} onClick={async () => { setBusy(true); setError(''); try { setLookup(await request(`/api/works/${entry.work.id}/metadata`)) } catch (e) { setError(e instanceof Error ? e.message : 'Lookup failed') } finally { setBusy(false) } }}>Look up metadata</Button></div>
                {lookup && <div className="text-sm space-y-2"><p>{lookup.message}</p>{lookup.candidates.map(candidate => <div key={candidate.openLibraryId} className="border rounded p-3"><a href={candidate.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-600">{candidate.title}</a> · {candidate.authors.join(', ')} · {candidate.publicationYear ?? 'Year unknown'}<button type="button" className="block text-blue-600 mt-1" onClick={() => setEdit(v => ({ ...v, title: candidate.title, author: candidate.authors[0] ?? v.author, year: candidate.publicationYear?.toString() ?? v.year }))}>Use these values in the form</button></div>)}</div>}

              </form>}
            </li>
          })}</ol>
          {!entries.length && <p className="text-gray-500 py-8">No entries match this filter.</p>}
          {manage && <form className="border rounded-xl p-5 mt-6 space-y-3" onSubmit={e => { e.preventDefault(); perform(async () => {
            let workId = existingWorkId
            if (!workId) workId = (await request<{ work: { id: string } }>('/api/works', 'POST', { title: newTitle, authorName: newAuthor })).work.id
            await request(`/api/series/${current.id}/entries`, 'POST', { workId, position: newPosition ? Number(newPosition) : null, entryType: newType, isConfirmed: false })
            setNewTitle(''); setNewAuthor(''); setExistingWorkId(''); setNewPosition(''); setNewType('MAIN')
          }, 'Checklist entry added. Ownership has not changed.') }}>
            <h3 className="font-semibold">Add a checklist entry</h3><p className="text-sm text-gray-500">A work can belong to several series. Link a physical edition separately when you own it.</p>
            <label className="block text-sm">Existing work <select className="block w-full border rounded p-2 mt-1 bg-white dark:bg-gray-900" value={existingWorkId} onChange={e => setExistingWorkId(e.target.value)}><option value="">Create a new work…</option>{works.map(work => <option key={work.id} value={work.id}>{work.title} — {work.authorName}</option>)}</select></label>
            {!existingWorkId && <div className="grid sm:grid-cols-2 gap-3"><Input label="Title" required value={newTitle} onChange={e => setNewTitle(e.target.value)} /><Input label="Author" required value={newAuthor} onChange={e => setNewAuthor(e.target.value)} /></div>}
            <div className="flex flex-wrap gap-3"><Input label="Position (optional)" type="number" min="0" max="99999.999" step="0.001" value={newPosition} onChange={e => setNewPosition(e.target.value)} /><label className="text-sm">Entry type <select className="block border rounded p-2 mt-1 bg-white dark:bg-gray-900" value={newType} onChange={e => setNewType(e.target.value)}>{['MAIN', 'PREQUEL', 'NOVELLA', 'COMPANION', 'OTHER'].map(type => <option key={type}>{type}</option>)}</select></label></div>
            <Button size="sm" type="submit" disabled={busy || reviewBusy || !online}>Add entry</Button>
          </form>}
    </>
  }

  return <div className="indexed-page max-w-6xl mx-auto px-5 sm:px-8 pt-3 pb-6">
    <div className="page-heading flex flex-wrap justify-between items-end gap-4 mb-6">
      <div><p className="page-kicker">Every book, every chapter</p><h1 className="text-3xl font-bold mt-1">The whole story</h1><p className="page-subtitle">Your shelves, your reading progress, and the books still to find.</p></div>
      <ActionMenu label="Series actions" items={[
        ...(ownershipSuggestions.length ? [{ label: `Review suggested ownership (${ownershipSuggestions.length})`, onSelect: () => {
          const first = ownershipSuggestions[0];
          openManagement(first.seriesId); setFilter('ownership'); setSearch(''); setReviewWorkId(first.workId);
        } }] : []),
        { label: 'Shopping mode', href: '/shopping' },
        { label: 'Import collection', href: '/library/import' },
        { label: 'Merge duplicate series', href: '/series/merge' },
        { label: 'Import series checklist (JSON)', onSelect: () => setShowImport(value => !value) },
      ]} />
    </div>

    {!online && <p role="status" className="mb-4 text-amber-700">You are offline. Series changes need an internet connection; your cached library is available in Library.</p>}
    {!managing && error && <p role="alert" className="mb-4 rounded-lg bg-red-50 text-red-700 p-3">{error}</p>}
    {!managing && notice && <p role="status" className="mb-4 rounded-lg bg-green-50 text-green-800 p-3">{notice}</p>}
    {showImport && <section className="border rounded-xl p-5 mb-6 space-y-4 bg-white dark:bg-gray-900">
      <h2 className="text-lg font-semibold">Import your verified collection</h2><Link href="/library/import" className="block text-sm underline">Import an Excel spreadsheet directly — no JSON conversion needed</Link>
      <p className="text-sm text-gray-600 dark:text-gray-400">Upload the collection manifest generated from your Excel master and Word checklists. Preview checks your library and saves unresolved questions for review. Books and works change only when you apply the import or confirm a correction.</p>
      <label className="block text-sm font-medium">Collection manifest <input className="block mt-2" type="file" accept=".json,application/json" disabled={busy || reviewBusy || !online} onChange={async event => {
        const file = event.target.files?.[0]; event.target.value = ''; setManifest(null); setReport(null)
        if (!file) return
        setBusy(true); setError('')
        try {
          if (/\.xlsx?$/i.test(file.name)) throw new Error('For Excel files, use the direct spreadsheet import link above.');
          if (file.size > 5_000_000) throw new Error('This collection file is too large.')
          const data: unknown = JSON.parse(await file.text())
          const preview = await request<ImportReport>('/api/collection-import', 'POST', { mode: 'preview', manifest: data })
          setManifest(data); setReport(preview)
        } catch (e) { setError(e instanceof Error ? e.message : 'Unable to preview the collection') } finally { setBusy(false) }
      }} /></label>
      {report && <>
        <p className="font-medium">{report.summary.sourceOwned} source books · {report.summary.series} series · {report.summary.entries} checklist entries</p>
        <p className="text-sm">{report.summary.newOwned} books to add · {report.summary.existingOwned} existing editions to reuse</p>
        <p className="text-sm">Source reading statuses: {Object.entries(report.summary.expectedStatuses).map(([key, count]) => `${count} ${statuses[key as keyof typeof statuses]}`).join(' · ')}</p>
        {report.applied && <p role="status">Imported {report.actualOwned} physical books. {report.reconciled ? 'Reading counts match the source.' : 'Reading counts differ because existing library corrections were preserved; review the differences below.'}</p>}
        {report.issues.length > 0 && <a href="/library/review" className="block text-blue-600 underline">Open metadata review center</a>}
        {report.issues.length > 0 && <details open={report.issues.some(i => i.blocking)}><summary className="cursor-pointer font-medium">{report.issues.length} import notes</summary><ul className="mt-3 space-y-2 text-sm max-h-64 overflow-y-auto">{report.issues.map((issue, index) => <li key={`${issue.sourceKey}-${index}`} className={issue.blocking ? 'text-red-700' : ''}>{issue.title && <strong>{issue.title}: </strong>}{issue.message}</li>)}</ul></details>}
        {manifest && !report.applied && <Button disabled={busy || reviewBusy || !online || !report.ready} onClick={() => perform(async () => setReport(await request<ImportReport>('/api/collection-import', 'POST', { mode: 'apply', manifest })), 'Collection imported. Existing metadata was preserved.')}>Import this collection</Button>}
      </>}
    </section>}
    {loading ? <p role="status" className="py-12 text-center">Loading your series…</p> : <div className="min-w-0">
      <div className="space-y-4">
        <SearchInput aria-label="Search series, authors or titles" placeholder="Search series, authors or titles" value={search} onValueChange={setSearch} suggestions={[...series.map(item => ({ value: item.name, detail: 'Series' })), ...bookSearchSuggestions(series.flatMap(item => item.entries.map(entry => entry.work)))]} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showUnowned} onChange={event => setShowUnowned(event.target.checked)} />Show series with no owned books</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hideFullyOwned} onChange={event => setHideFullyOwned(event.target.checked)} />Hide fully owned series</label>
        <SeriesShelves series={visibleSeries} selected={selected} onSelect={chooseSeries} details={s => <>{selected === s.id && <section id={`series-details-${s.id}`} aria-label={`${s.name} checklist`} className="min-w-0 py-4">
        {current && stats ? <>
          <div className="border rounded-2xl p-6 mb-5 bg-white dark:bg-gray-900">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">{current.name}</h2><Button type="button" size="sm" variant="secondary" disabled={busy || reviewBusy} onClick={() => openManagement(current.id)}>Manage checklist</Button></div>{current.description && <p className="mt-2 text-gray-600 dark:text-gray-400">{current.description}</p>}
            <div className="grid grid-cols-3 gap-4 my-5">{[['Owned', stats.owned], ['Missing', stats.missing], ['Read', stats.read]].map(([label, count]) => <div key={label}><span className="block text-3xl font-semibold">{count}</span><span className="text-sm text-gray-500">{label}</span></div>)}</div>
            <p className="text-xs text-gray-500">{stats.total} entries recorded. Checklist completeness is unverified; unconfirmed positions need review. Missing publication years remain unknown.</p>
          </div>
          {renderChecklist(false)}
        </> : <div className="border border-dashed rounded-2xl p-12 text-center"><h2 className="text-xl font-semibold">Start a series checklist</h2><p className="text-gray-500 mt-2">Import your collection or create a series to see owned books and missing entries together.</p></div>}
      </section>}</>} />
        {current && managing && <EditorDialog key={current.id} title="Manage checklist" subtitle={current.name} className="series-checklist-dialog" dirty={managementDirty} busy={busy || reviewBusy} onClose={closeManagement}>
          <section aria-label={`Manage ${current.name} checklist`} className="space-y-4">
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
            {renderChecklist(true)}
            <footer className="manual-add-footer"><Button type="button" variant="secondary" disabled={busy || reviewBusy} onClick={event => event.currentTarget.closest('dialog')?.querySelector<HTMLButtonElement>('.filter-close')?.click()}>Done</Button></footer>
          </section>
        </EditorDialog>}


        {!visibleSeries.length && <p className="text-sm text-gray-500">{hideFullyOwned ? 'No series match these filters. Fully owned series are hidden.' : 'No series found.'}</p>}
        <form className="border-t pt-4 space-y-2" onSubmit={e => { e.preventDefault(); perform(async () => { const result = await request<{ series: ChecklistSeries }>('/api/series', 'POST', { name: newName }); openManagement(result.series.id); setNewName('') }, 'Series created.') }}>
          <Input label="New series" required maxLength={250} value={newName} onChange={e => setNewName(e.target.value)} />
          <Button size="sm" disabled={busy || reviewBusy || !online || !newName.trim()} type="submit">Create series</Button>
        </form>
      </div>

    </div>}
  </div>
}
