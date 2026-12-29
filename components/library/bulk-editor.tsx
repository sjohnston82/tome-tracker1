'use client';
import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useUndo } from './undo-provider';
type Book = { id: string; title: string; authorName: string; updatedAt: string };
export function BulkEditor({ books, disabled, onChanged, onClose }: { books: Book[]; disabled: boolean; onChanged: () => Promise<void>; onClose: () => void }) {
  const { offerUndo } = useUndo();
  const versions = useRef<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]), [query, setQuery] = useState(''), [limit, setLimit] = useState(30);
  const [status, setStatus] = useState(''), [location, setLocation] = useState(''), [tags, setTags] = useState('');
  const [changeLocation, setChangeLocation] = useState(false), [changeTags, setChangeTags] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const filtered = books.filter(book => `${book.title} ${book.authorName}`.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => { setSelected(previous => previous.filter(id => books.some(book => book.id === id))); }, [books]);
  return <section className="shopping-check space-y-4 mb-5" aria-label="Bulk edit books"><div className="flex justify-between"><h2 className="text-xl">Edit multiple books</h2><button type="button" disabled={busy} onClick={onClose}>Close</button></div><p className="text-sm">Select up to 200 books. Only the fields you choose will change. Reading dates and progress logs are preserved.</p>
    <Input label="Find books to select" value={query} onChange={e => { setQuery(e.target.value); setLimit(30); }} />
    <div className="flex flex-wrap gap-4 text-sm"><button type="button" disabled={disabled || busy || filtered.length > 200} className="underline" onClick={() => { versions.current = Object.fromEntries(filtered.map(book => [book.id, book.updatedAt])); setSelected(filtered.map(book => book.id)); }}>Select all matches ({filtered.length})</button><button type="button" className="underline" onClick={() => setSelected([])}>Clear selection</button><span>{selected.length} selected</span></div>
    <ul className="bulk-book-list">{filtered.slice(0, limit).map(book => <li key={book.id}><label className="flex items-start gap-3 py-2"><input aria-label={`${book.title} by ${book.authorName}`} type="checkbox" disabled={disabled || busy || (!selected.includes(book.id) && selected.length >= 200)} checked={selected.includes(book.id)} onChange={e => { if (e.target.checked) versions.current[book.id] = book.updatedAt; setSelected(previous => e.target.checked ? [...previous, book.id] : previous.filter(id => id !== book.id)); }} /><span>{book.title}<small className="block text-gray-500">{book.authorName}</small></span></label></li>)}</ul>
    {filtered.length > limit && <button type="button" className="text-sm underline" onClick={() => setLimit(value => value + 30)}>Show 30 more</button>}
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault(); if (busy || disabled || !selected.length) return; setBusy(true); setError('');
      try {
        const changes = { ...(status ? { readingStatus: status } : {}), ...(changeLocation ? { shelfLocation: location.trim() || null } : {}), ...(changeTags ? { tags: [...new Set(tags.split(',').map(value => value.trim()).filter(Boolean))] } : {}) };
        if (!Object.keys(changes).length) throw new Error('Choose at least one field to change.');
        const response = await fetch('/api/library/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'patch', books: selected.map(id => ({ id, updatedAt: versions.current[id] })), changes }) });
        const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Bulk update failed.');
        offerUndo(data.undo, `${selected.length} books updated.`); setSelected([]); setStatus(''); setLocation(''); setTags(''); setChangeLocation(false); setChangeTags(false); await onChanged();
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update books.'); } finally { setBusy(false); }
    }}><label className="block text-sm">Reading status<select className="block w-full border rounded-lg p-2" value={status} onChange={e => setStatus(e.target.value)}><option value="">Keep existing statuses</option><option value="READ">Read</option><option value="UNREAD">Unread</option><option value="READING">Currently reading</option><option value="PAUSED">Paused</option><option value="DNF">Did not finish</option><option value="UNKNOWN">Unknown</option></select></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={changeLocation} onChange={e => setChangeLocation(e.target.checked)} />Change shelf location (blank clears it)</label>{changeLocation && <Input label="New shelf location" maxLength={200} value={location} onChange={e => setLocation(e.target.value)} />}
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={changeTags} onChange={e => setChangeTags(e.target.checked)} />Replace tags (blank clears them)</label>{changeTags && <Input label="New tags, separated by commas" value={tags} onChange={e => setTags(e.target.value)} />}
      {disabled && <p role="status">Reconnect and refresh your library before making bulk changes.</p>}{error && <p role="alert">{error}</p>}<Button type="submit" disabled={disabled || busy || !selected.length} loading={busy}>Apply to {selected.length} books</Button>
    </form>
  </section>;
}
