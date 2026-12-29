'use client'
import { useEffect, useRef, useState } from 'react'
import { EditorDialog } from '@/components/ui/editor-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { readingItemLabels, type ReadingItemView } from '@/lib/reading/items'
import type { SearchResult } from '@/lib/metadata/types'
const blank = { title: '', authorName: '', isbn: '', format: 'PRINT', access: 'LIBRARY', totalUnits: '', readingStatus: 'UNREAD', finishedOn: '', coverUrl: null as string | null }
export function ReadingItemCapture({ onClose, onSaved }: { onClose: () => void; onSaved: (item: ReadingItemView) => void }) {
  const [form, setForm] = useState(blank), [query, setQuery] = useState(''), [results, setResults] = useState<SearchResult[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const life = useRef(new AbortController()), pending = useRef({ key: '', id: '' }), locked = useRef(false)
  useEffect(() => { const controller = new AbortController(); life.current = controller; return () => controller.abort() }, [])
  const dirty = JSON.stringify(form) !== JSON.stringify(blank) || !!query
  return <EditorDialog title="Add other reading" subtitle="Borrowed, library and digital books" dirty={dirty} busy={busy} onClose={onClose}>
    <p className="text-sm mb-4">This saves a reading record, not an owned physical book. It won’t fill missing series entries or change shopping ownership checks.</p>
    <form className="space-y-3 mb-5" onSubmit={async event => {
      event.preventDefault(); if (locked.current) return; locked.current = true; setBusy(true); setError(''); const signal = life.current.signal
      try { const response = await fetch(`/api/lookup/search?q=${encodeURIComponent(query)}`, { signal }); const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Search unavailable. You can enter the details below.'); if (!signal.aborted) setResults(data.results ?? []) } catch (error) { if (!signal.aborted) setError(error instanceof Error ? error.message : 'Search failed.') } finally { if (!signal.aborted) { locked.current = false; setBusy(false) } }
    }}><Input label="Find title and author (optional)" minLength={2} maxLength={300} value={query} disabled={busy} onChange={event => setQuery(event.target.value)} /><Button size="sm" variant="secondary" disabled={busy || query.trim().length < 2}>Search catalog</Button></form>
    {!!results.length && <ul className="space-y-2 mb-5 max-h-64 overflow-y-auto">{results.map((result, index) => <li key={index}><button type="button" className="border rounded-lg p-3 text-sm text-left w-full" disabled={busy} onClick={() => { setForm(current => ({ ...current, title: result.title, authorName: result.authors.join(' / '), isbn: result.isbn13 ?? '', coverUrl: result.coverUrl ?? null })); setResults([]); setQuery('') }}>{result.title} — {result.authors.join(' & ')}</button></li>)}</ul>}
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault(); if (locked.current) return; locked.current = true; setBusy(true); setError(''); const signal = life.current.signal
      const values = { ...form, totalUnits: form.totalUnits ? Number(form.totalUnits) : null, finishedOn: form.readingStatus === 'READ' && form.finishedOn ? form.finishedOn : null }, key = JSON.stringify(values)
      if (pending.current.key !== key) pending.current = { key, id: crypto.randomUUID() }
      try { const response = await fetch('/api/reading/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...values, requestId: pending.current.id }), signal }); const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Could not add this reading record.'); if (!signal.aborted) { setForm(blank); setQuery(''); setResults([]); onSaved(data.item) } } catch (error) { if (!signal.aborted) setError(error instanceof Error ? error.message : 'Could not save this reading record.') } finally { if (!signal.aborted) { locked.current = false; setBusy(false) } }
    }}>
      <Input label="Title" required maxLength={500} value={form.title} disabled={busy} onChange={event => setForm({ ...form, title: event.target.value })} /><Input label="Author" required maxLength={200} value={form.authorName} disabled={busy} onChange={event => setForm({ ...form, authorName: event.target.value })} />
      <div className="grid sm:grid-cols-2 gap-3"><label className="text-sm">Reading format<select className="block w-full border rounded-lg p-2" value={form.format} disabled={busy} onChange={event => setForm({ ...form, format: event.target.value, totalUnits: '' })}>{(['PRINT', 'EBOOK', 'AUDIO'] as const).map(value => <option key={value} value={value}>{readingItemLabels[value]}</option>)}</select></label><label className="text-sm">How you access it<select className="block w-full border rounded-lg p-2" value={form.access} disabled={busy} onChange={event => setForm({ ...form, access: event.target.value })}>{(['LIBRARY', 'BORROWED', 'DIGITAL'] as const).map(value => <option key={value} value={value}>{readingItemLabels[value]}</option>)}</select></label></div>
      <Input label="ISBN (optional)" maxLength={40} value={form.isbn} disabled={busy} onChange={event => setForm({ ...form, isbn: event.target.value })} /><Input label={form.format === 'AUDIO' ? 'Total duration in minutes (optional)' : 'Total pages (optional)'} type="number" min={1} max={1000000} value={form.totalUnits} disabled={busy} onChange={event => setForm({ ...form, totalUnits: event.target.value })} />
      <label className="block text-sm">Reading status<select className="block border rounded-lg p-2" value={form.readingStatus} disabled={busy} onChange={event => setForm({ ...form, readingStatus: event.target.value })}><option value="UNREAD">Unread</option><option value="READING">Currently reading</option><option value="READ">Read</option><option value="UNKNOWN">Unknown</option></select></label>
      {form.readingStatus === 'READ' && <Input label="Known finish date (optional)" type="date" min="1900-01-01" value={form.finishedOn} disabled={busy} onChange={event => setForm({ ...form, finishedOn: event.target.value })} />}<p className="text-xs">Leave unknown dates and lengths blank. A finish date adds a completion; it does not estimate past pages or listening time.</p>
      {error && <p role="alert">{error}</p>}<Button disabled={busy}>Save reading record</Button>
    </form>
  </EditorDialog>
}
