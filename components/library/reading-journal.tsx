'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useBookFormState } from './book-surface-state'
import { journalKinds, journalLabels, type JournalNote, type JournalResult } from '@/lib/reading/journal'
export function JournalSection({ bookId }: { bookId: string }) {
  const [opened, setOpened] = useState(false)
  return <details className="book-details-section" onToggle={event => { if (event.currentTarget.open) setOpened(true) }}><summary>Reading journal</summary>{opened && <ReadingJournal bookId={bookId} />}</details>
}
export function ReadingJournal({ bookId }: { bookId?: string }) {
  const [result, setResult] = useState<JournalResult | null>(null), [query, setQuery] = useState(''), [applied, setApplied] = useState(''), [filterKind, setFilterKind] = useState('all'), [cursor, setCursor] = useState<string | null>(null), [attempt, setAttempt] = useState(0)
  const [kind, setKind] = useState<typeof journalKinds[number]>('THOUGHT'), [text, setText] = useState(''), [page, setPage] = useState(''), [chapter, setChapter] = useState(''), [sessionId, setSessionId] = useState(''), [editing, setEditing] = useState<JournalNote | null>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [removed, setRemoved] = useState<JournalNote | null>(null), [loading, setLoading] = useState(true)
  const pending = useRef({ signature: '', id: '' }), scope = useRef(bookId); scope.current = bookId
  useBookFormState(!!(text || page || chapter || editing), busy)
  const params = new URLSearchParams({ q: applied, kind: filterKind }); if (bookId) params.set('bookId', bookId); if (cursor) params.set('cursor', cursor)
  const requestKey = params.toString()
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('')
    fetch(`/api/reading/journal?${requestKey}`, { cache: 'no-store', signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Unable to load your journal.'); if (!controller.signal.aborted) setResult(data) }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load your journal.') }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [requestKey, attempt])
  function clear() { setEditing(null); setKind('THOUGHT'); setText(''); setPage(''); setChapter(''); setSessionId(''); pending.current = { signature: '', id: '' } }
  async function mutate(body: Record<string, unknown>, clearForm = false) {
    if (busy) return
    const currentBook = bookId; setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/reading/journal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), data = await response.json()
      if (!response.ok) throw new Error(data.message ?? 'Unable to save this note.')
      if (scope.current === currentBook) {
        if (clearForm) clear()
        setRemoved(body.action === 'remove' ? data.entry : null); setNotice(body.action === 'remove' ? 'Note removed. You can undo it below.' : 'Journal saved.'); setCursor(null); setAttempt(value => value + 1)
      }
    } catch (error) { if (scope.current === currentBook) setError(error instanceof Error ? error.message : 'Your note could not be saved. The draft is kept.') }
    finally { if (scope.current === currentBook) setBusy(false) }
  }
  function saveNote() {
    const values = { kind, text, page: page ? Number(page) : null, chapter: chapter || null }
    if (editing) { void mutate({ action: 'edit', id: editing.id, version: editing.version, ...values }, true); return }
    const body = { action: 'create', bookId, sessionId: sessionId || null, ...values }, signature = JSON.stringify(body)
    if (pending.current.signature !== signature) pending.current = { signature, id: crypto.randomUUID() }
    void mutate({ ...body, requestId: pending.current.id }, true)
  }
  function edit(note: JournalNote) { setEditing(note); setKind(note.kind); setText(note.text); setPage(note.page?.toString() ?? ''); setChapter(note.chapter ?? ''); setSessionId(note.sessionId ?? '') }
  return <section aria-label="Private reading journal" className="space-y-4 pt-3">
    <p className="text-sm text-gray-500">Private notes, separate from progress totals. Optional page and chapter references stay tied to the edition you recorded.</p>
    {error && <div role="alert">{error} <button type="button" className="underline" disabled={busy} onClick={() => setAttempt(value => value + 1)}>Refresh journal</button></div>}{notice && <p role="status">{notice}</p>}
    {(bookId || editing) && <form className="space-y-3 border rounded-xl p-4" onSubmit={event => { event.preventDefault(); saveNote() }}>
      <label className="block text-sm">Note type<select className="block border rounded-lg p-2 mt-1" value={kind} disabled={busy} onChange={event => setKind(event.target.value as typeof kind)}>{journalKinds.map(kind => <option key={kind} value={kind}>{journalLabels[kind]}</option>)}</select></label>
      <label className="block text-sm">Journal note<textarea className="block w-full border rounded-lg p-3 mt-1" rows={4} required maxLength={10000} value={text} disabled={busy} onChange={event => setText(event.target.value)} /></label>
      <div className="grid sm:grid-cols-2 gap-3"><Input label="Page reference (optional)" type="number" min={0} max={1000000} value={page} disabled={busy} onChange={event => setPage(event.target.value)} /><Input label="Chapter reference (optional)" maxLength={100} value={chapter} disabled={busy} onChange={event => setChapter(event.target.value)} /></div>
      {!editing && !!result?.context?.sessions.length && <label className="block text-sm">Reading session (optional)<select className="block border rounded-lg p-2 mt-1" value={sessionId} disabled={busy} onChange={event => setSessionId(event.target.value)}><option value="">No session link</option>{result.context.sessions.map(session => <option key={session.id} value={session.id}>{session.finishedAt || session.finishedOn ? 'Completed read' : 'Reading session'} · {session.finishedOn ?? new Date(session.finishedAt ?? session.trackedAt).toLocaleDateString()}</option>)}</select></label>}
      <div className="flex gap-3"><Button type="submit" size="sm" disabled={busy || !text.trim()}>{editing ? 'Save note correction' : 'Save journal note'}</Button><Button type="button" size="sm" variant="secondary" disabled={busy} onClick={clear}>Cancel note</Button></div>
    </form>}
    <form className="flex flex-wrap gap-3 items-end" onSubmit={event => { event.preventDefault(); setApplied(query); setCursor(null); setAttempt(value => value + 1) }}><Input label="Search your notes" type="search" maxLength={200} value={query} onChange={event => setQuery(event.target.value)} /><label className="text-sm">Note filter<select className="block border rounded-lg p-2 mt-1" value={filterKind} onChange={event => { setFilterKind(event.target.value); setCursor(null) }}><option value="all">All note types</option>{journalKinds.map(kind => <option key={kind} value={kind}>{journalLabels[kind]}</option>)}</select></label><Button type="submit" size="sm" variant="secondary">Search notes</Button></form>
    {loading && <p role="status">Loading journal…</p>}
    {removed && <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void mutate({ action: 'restore', id: removed.id, version: removed.version })}>Undo note removal</Button>}
    {result && <><ul className="space-y-4">{result.entries.map(note => <li key={note.id} className="border rounded-xl p-4 space-y-2"><p className="font-medium">{note.title} · {journalLabels[note.kind]}</p><p className="text-xs text-gray-500">{note.authorName}{note.page === null ? '' : ` · Page ${note.page}`}{note.chapter ? ` · ${note.chapter}` : ''}{note.readingItemId ? ' · Reading without owning' : !note.bookId ? ' · Copy no longer in library' : ''}{note.isbn13 ? ` · ISBN ${note.isbn13}` : ''}</p><p className="whitespace-pre-wrap break-words">{note.text}</p><p className="text-xs text-gray-500">Captured {new Date(note.createdAt).toLocaleString()}</p><div className="flex gap-4 text-sm"><button type="button" className="underline" disabled={busy || !!editing || !!text} onClick={() => edit(note)}>Edit note</button><button type="button" className="underline" disabled={busy || !!editing || !!text} onClick={() => void mutate({ action: 'remove', id: note.id, version: note.version })}>Remove note</button></div></li>)}</ul>{!result.entries.length && !loading && <p className="text-sm text-gray-500">No journal notes match this view.</p>}<div className="flex flex-wrap gap-4 text-sm">{cursor && <button type="button" className="underline" onClick={() => setCursor(null)}>Newest notes</button>}{result.nextCursor && <button type="button" className="underline" onClick={() => setCursor(result.nextCursor)}>Older notes</button>}<a className="underline" href={`/api/reading/journal?${new URLSearchParams({ q: applied, kind: filterKind, ...(bookId ? { bookId } : {}), format: 'markdown' })}`}>Download this journal selection as Markdown</a></div></>}
  </section>
}
