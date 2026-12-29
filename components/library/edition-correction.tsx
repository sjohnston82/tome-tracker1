'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { editionFields, type EditionField } from '@/lib/books/edition'
import type { PageCountResult } from '@/lib/metadata/page-counts'
import type { CoverOption } from '@/lib/metadata/cover-options'
import { BookCover } from './book-cover'
import { useBookFormState } from './book-surface-state'
type Book = { id: string; updatedAt: string; isbn13?: string | null; isbn10?: string | null; publisher?: string | null; format?: string | null; coverUrl?: string | null; coverLocked?: boolean; editionPages?: number | null }
type Values = Record<EditionField, string>
const values = (book: Book): Values => ({ isbn: book.isbn13 ?? book.isbn10 ?? '', publisher: book.publisher ?? '', format: book.format ?? '', coverUrl: book.coverUrl ?? '', editionPages: book.editionPages?.toString() ?? '' })
const labels: Record<EditionField, string> = { isbn: 'ISBN', publisher: 'Publisher', format: 'Format', coverUrl: 'Cover address', editionPages: 'Edition page count' }

export function EditionCorrection({ book, onSaved }: { book: Book; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<Values>(() => values(book)), [selected, setSelected] = useState<EditionField[]>([])
  const [covers, setCovers] = useState<CoverOption[]>([])
  const [coverWarnings, setCoverWarnings] = useState<string[]>([])
  const [options, setOptions] = useState<PageCountResult | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const active = useRef<AbortController | null>(null), version = useRef(book.updatedAt)
  useEffect(() => () => active.current?.abort(), [book.id])
  useBookFormState(open && (selected.length > 0 || JSON.stringify(draft) !== JSON.stringify(values(book))), busy)
  function start() { version.current = book.updatedAt; setDraft(values(book)); setSelected([]); setError(''); setNotice(''); setOptions(null); setCovers([]); setCoverWarnings([]); setOpen(true) }
  async function lookup() {
    active.current?.abort(); const controller = new AbortController(); active.current = controller; setBusy(true); setError('')
    try {
      const query = new URLSearchParams({ editions: 'all', isbn: draft.isbn })
      const response = await fetch(`/api/books/${book.id}/page-count?${query}`, { signal: controller.signal }); const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Edition suggestions are unavailable. You can enter the printed details.')
      if (!controller.signal.aborted) setOptions(data)
    } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Edition lookup failed.') }
    finally { if (!controller.signal.aborted) setBusy(false) }
  }
  async function lookupCovers() {
    active.current?.abort(); const controller = new AbortController(); active.current = controller; setBusy(true); setError('')
    try {
      const response = await fetch(`/api/books/${book.id}/covers`, { signal: controller.signal }); const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Cover suggestions could not be loaded.')
      if (!controller.signal.aborted) { setCovers(data.options ?? []); setCoverWarnings(data.warnings ?? []) }
    } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Cover lookup failed.') }
    finally { if (!controller.signal.aborted) setBusy(false) }
  }
  async function save() {
    if (busy || !selected.length) return
    active.current?.abort(); const controller = new AbortController(); active.current = controller; setBusy(true); setError('')
    try {
      const changes = Object.fromEntries(selected.map(field => [field, field === 'editionPages' ? (draft[field] ? Number(draft[field]) : null) : draft[field] || null]))
      const response = await fetch(`/api/books/${book.id}/edition`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedUpdatedAt: version.current, changes }), signal: controller.signal })
      const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Edition changes could not be saved.')
      if (controller.signal.aborted) return
      setOpen(false); setSelected([]); setDraft(values(data.book)); setNotice('Selected edition details saved. Reading history is unchanged.'); await onSaved()
    } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not save edition changes.') }
    finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="space-y-3">
    {!open ? <Button type="button" variant="secondary" onClick={start}>Correct edition</Button> : <>
      <p className="text-sm">Compare the printed copy with these suggestions, then select each field to change. A cover choice alone does not identify an edition. Original publication years and existing reading logs stay unchanged.</p>
      <Button type="button" variant="secondary" disabled={busy} onClick={() => void lookup()}>Find edition suggestions</Button>
      {options && <div className="space-y-2">{options.warnings.map(warning => <p className="text-sm" key={warning}>{warning}</p>)}{!options.options.length && <p>No edition suggestions found. Enter the details below.</p>}{options.options.map((option, index) => <Button type="button" variant="secondary" key={index} disabled={busy} onClick={() => { setDraft(current => ({ ...current, isbn: option.isbn ?? current.isbn, publisher: option.publisher ?? current.publisher, editionPages: String(option.pages) })); setSelected(current => [...new Set([...current, 'editionPages' as const, ...(option.isbn ? ['isbn' as const] : []), ...(option.publisher ? ['publisher' as const] : [])])]) }}>Review {option.pages} pages · {option.publisher || 'Unknown publisher'} · {option.isbn || 'No ISBN'} · {option.source}</Button>)}</div>}
      <Button type="button" variant="secondary" disabled={busy} onClick={() => void lookupCovers()}>Find cover suggestions</Button>
      {coverWarnings.map(warning => <p key={warning} className="text-sm">{warning}</p>)}
      {!!covers.length && <div className="flex gap-3 overflow-x-auto p-2">{covers.map((cover, index) => <button type="button" key={index} disabled={busy} className="shrink-0 text-sm w-28 space-y-2" onClick={() => { setDraft(current => ({ ...current, coverUrl: cover.url })); setSelected(current => [...new Set([...current, 'coverUrl' as const])]) }}><BookCover url={cover.url} title={cover.title} /><span>Review cover · {cover.source}{cover.isbn ? ` · ${cover.isbn}` : ''}</span></button>)}</div>}
      <div className="space-y-4">{editionFields.map(field => <div key={field} className="border rounded-lg p-3 space-y-2"><label className="flex gap-2 text-sm font-medium"><input type="checkbox" disabled={busy} checked={selected.includes(field)} onChange={event => setSelected(current => event.target.checked ? [...current, field] : current.filter(item => item !== field))} />Change {labels[field]}</label><p className="text-sm">Current: {values(book)[field] || 'Unknown'}{field === 'coverUrl' && book.coverLocked ? ' (manually locked)' : ''}</p><label className="block text-sm">Proposed {labels[field]}{field === 'format' ? <select className="block w-full border rounded-lg p-2" value={draft[field]} disabled={busy} onChange={event => setDraft({ ...draft, [field]: event.target.value })}><option value="">Unknown</option>{['Paperback', 'Hardcover', 'Mass-market paperback', 'Leather-bound', 'Other'].map(format => <option key={format}>{format}</option>)}</select> : <input className="block w-full border rounded-lg p-2" type={field === 'editionPages' ? 'number' : 'text'} min={field === 'editionPages' ? 1 : undefined} max={field === 'editionPages' ? 1000000 : undefined} value={draft[field]} disabled={busy} onChange={event => setDraft({ ...draft, [field]: event.target.value })} />}</label></div>)}</div>
      <p className="text-sm">Page count is saved for this edition and future reads. To change an active read’s total, review its page settings separately. No logged page is rescaled. Selecting a cover explicitly replaces its current choice and locks the new cover.</p>
      <div className="flex gap-3"><Button type="button" disabled={busy || !selected.length} onClick={() => void save()}>Apply selected changes</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => { setOpen(false); setSelected([]); setDraft(values(book)); setError('') }}>Cancel edition changes</Button></div>
    </>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>
}
