'use client';
import Link from 'next/link';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePreferences } from '@/lib/preferences';
import { extractIsbnFromBarcode } from '@/lib/books/isbn';
import { createBookSchema } from '@/lib/books/validation';

const emptyForm = { title: '', authorName: '', isbn13: '', publisher: '', publicationYear: '', seriesName: '', seriesNumber: '', tags: '', genres: '', readingStatus: 'UNREAD' };
type Form = typeof emptyForm;
type Match = { id: string; title: string; author: string };

export function ManualAddDialog({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void | Promise<void> }) {
  const { preferences } = usePreferences();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null), titleInput = useRef<HTMLInputElement>(null);
  const successMessage = useRef<HTMLParagraphElement>(null);
  const busy = useRef(false);
  const lookup = useRef<AbortController | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [working, setWorking] = useState<'save' | 'lookup' | 'duplicates' | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [matches, setMatches] = useState<Match[]>([]);
  const [saved, setSaved] = useState<{ id: string; title: string } | null>(null);
  const [discard, setDiscard] = useState(false);
  const dirty = Object.keys(emptyForm).some(key => form[key as keyof Form] !== emptyForm[key as keyof Form]);
  useLayoutEffect(() => { if (saved) successMessage.current?.focus(); }, [saved]);
  useLayoutEffect(() => {
    const panel = dialog.current!, opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (typeof panel.showModal === 'function') panel.showModal(); else panel.setAttribute('open', '');
    titleInput.current?.focus();
    return () => {
      lookup.current?.abort();
      if (typeof panel.close === 'function' && panel.open) panel.close(); else panel.removeAttribute('open');
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  function close() { if (busy.current) return; if (dirty) setDiscard(true); else onClose(); }
  function change(field: keyof Form, value: string) {
    setForm(previous => ({ ...previous, [field]: value })); setMatches([]); setError(''); setNotice('');
  }
  async function findMetadata() {
    const isbn = extractIsbnFromBarcode(form.isbn13);
    if (!isbn) { setError('Enter a valid ISBN-10 or ISBN-13. Hyphens are fine.'); return; }
    if (busy.current) return;
    const controller = new AbortController(); lookup.current = controller;
    const snapshot = form;
    busy.current = true; setWorking('lookup'); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/lookup/isbn/${isbn}`, { signal: controller.signal });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(data.message || 'Book details could not be loaded.');
      if (!data.metadata) { setNotice('No details found for this ISBN. You can still enter the book manually.'); return; }
      const metadata = data.metadata;
      const suggestions: Partial<Form> = { title: metadata.title || '', authorName: metadata.authors?.join(' & ') || '', publisher: metadata.publisher || '', publicationYear: metadata.publishedYear ? String(metadata.publishedYear) : '', seriesName: metadata.seriesName || '', seriesNumber: metadata.seriesNumber != null ? String(metadata.seriesNumber) : '', genres: metadata.subjects?.slice(0, 10).join(', ') || '' };
      setForm(previous => {
        const next = { ...previous };
        for (const [key, value] of Object.entries(suggestions)) {
          const field = key as keyof Form;
          if (!snapshot[field] && !previous[field]) next[field] = value!;
        }
        return next;
      });
      setNotice(data.owned ? 'You already own this ISBN. Check your library before adding it again.' : 'Available details filled in. Review them before saving; your entries were preserved.');
    } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Book details could not be loaded.'); }
    finally { busy.current = false; setWorking(null); }
  }
  async function checkDuplicates() {
    if (busy.current || !form.title.trim() || !form.authorName.trim()) return;
    busy.current = true; setWorking('duplicates'); setError(''); setNotice('');
    try {
      const response = await fetch('/api/books/check-duplicate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: form.title.trim(), authorName: form.authorName.trim() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Duplicate check failed.');
      setMatches(data.matches || []);
      if (!data.matches?.length) setNotice('No likely duplicates found.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Duplicate check failed.'); }
    finally { busy.current = false; setWorking(null); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (busy.current) return;
    const isbn = form.isbn13.trim() ? extractIsbnFromBarcode(form.isbn13) : null;
    if (form.isbn13.trim() && !isbn) { setError('Enter a valid ISBN-10 or ISBN-13, or leave ISBN blank.'); return; }
    if (!form.title.trim() || !form.authorName.trim()) { setError('Enter a title and author.'); return; }
    busy.current = true; setWorking('save'); setError(''); setNotice('');
    try {
      const payload = { title: form.title.trim(), authorName: form.authorName.trim(), isbn13: isbn, publisher: form.publisher.trim() || null, publicationYear: form.publicationYear ? Number(form.publicationYear) : null, seriesName: form.seriesName.trim() || null, seriesNumber: form.seriesNumber ? Number(form.seriesNumber) : null, tags: form.tags.split(',').map(value => value.trim()).filter(Boolean), genres: form.genres.split(',').map(value => value.trim()).filter(Boolean), readingStatus: form.readingStatus, source: 'MANUAL' };
      const validation = createBookSchema.safeParse(payload);
      if (!validation.success) { const issue = validation.error.issues[0]; throw new Error(`${issue.path.join(' ')}: ${issue.message}`); }
      const response = await fetch('/api/books', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Auto-Covers': preferences.autoCovers ? 'on' : 'off' }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) {
        if (data.error_code === 'DUPLICATE_ISBN' && data.details?.existingBookId) setMatches([{ id: data.details.existingBookId, title: form.title, author: form.authorName }]);
        throw new Error(data.message || 'Failed to add book.');
      }
      setSaved({ id: data.book.id, title: form.title.trim() }); setForm(emptyForm); setMatches([]);
      // A refresh failure must never turn a completed save into a duplicate retry.
      void Promise.resolve().then(() => onSaved?.()).catch(() => setNotice('Book saved. Refresh your library to see the latest shelves.'));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Network error. Your entries are still here.'); }
    finally { busy.current = false; setWorking(null); }
  }
  return <dialog ref={dialog} className="manual-add-dialog" aria-labelledby={`${id}-title`} aria-modal="true" onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
  }} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
  }}>
    <div className="manual-add-handle" aria-hidden="true" />
    <header className="manual-add-heading"><div><h2 id={`${id}-title`}>Add a book</h2><p>A new place on your shelves.</p></div><button type="button" className="filter-close" aria-label="Close add book" disabled={!!working} onClick={close}>×</button></header>
    {discard ? <section className="space-y-4" aria-label="Unsaved book"><h3>Discard this book?</h3><p>Your unsaved entries will be lost.</p><div className="flex flex-wrap gap-3"><Button type="button" variant="secondary" autoFocus onClick={() => { setDiscard(false); requestAnimationFrame(() => titleInput.current?.focus()); }}>Keep editing</Button><Button type="button" variant="danger" onClick={onClose}>Discard changes</Button></div></section> : saved ? <section className="space-y-4" aria-label="Book added"><p ref={successMessage} tabIndex={-1} role="status"><strong>{saved.title}</strong> was added to your library.</p><Link href={`/library/book/${saved.id}`} className="underline">View book</Link><div className="flex flex-wrap gap-3"><Button type="button" onClick={() => { setSaved(null); setNotice(''); requestAnimationFrame(() => titleInput.current?.focus()); }}>Add another</Button><Button type="button" variant="secondary" onClick={onClose}>Done</Button></div></section> : <form onSubmit={save} onInvalidCapture={event => { (event.target as HTMLElement).closest('details')?.setAttribute('open', ''); }} className="space-y-4">
      <fieldset disabled={!!working} className="space-y-4">
        <Input ref={titleInput} label="Title" value={form.title} onChange={event => change('title', event.target.value)} required />
        <Input label="Author" value={form.authorName} onChange={event => change('authorName', event.target.value)} required />
        <div className="manual-isbn-row"><Input label="ISBN (optional)" placeholder="ISBN-10 or ISBN-13" value={form.isbn13} onChange={event => change('isbn13', event.target.value)} /><Button type="button" variant="secondary" disabled={!form.isbn13.trim() || !!working} loading={working === 'lookup'} onClick={findMetadata}>Look up ISBN</Button></div>
        <label className="manual-status" htmlFor={`${id}-status`}>Reading status<select id={`${id}-status`} value={form.readingStatus} onChange={event => change('readingStatus', event.target.value)}><option value="UNREAD">Unread</option><option value="READ">Read</option><option value="READING">Currently reading</option><option value="PAUSED">Paused</option><option value="DNF">Did not finish</option><option value="UNKNOWN">Unknown</option></select></label>
        <details className="manual-more"><summary>More details</summary><div className="manual-details-grid">
          <Input label="Publisher" value={form.publisher} onChange={event => change('publisher', event.target.value)} />
          <Input label="Publication year" type="number" min="1000" max="2100" step="1" value={form.publicationYear} onChange={event => change('publicationYear', event.target.value)} />
          <Input label="Series" value={form.seriesName} onChange={event => change('seriesName', event.target.value)} />
          <Input label="Series #" type="number" step="any" value={form.seriesNumber} onChange={event => change('seriesNumber', event.target.value)} />
          <Input label="Tags (comma separated)" value={form.tags} onChange={event => change('tags', event.target.value)} />
          <Input label="Genres (comma separated)" value={form.genres} onChange={event => change('genres', event.target.value)} />
        </div></details>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{notice && <p role="status" className="text-sm">{notice}</p>}
      {!!matches.length && <div className="manual-duplicates"><p>Possible duplicates:</p>{matches.map(match => <Link key={match.id} href={`/library/book/${match.id}`} target="_blank" rel="noopener noreferrer">{match.title} — {match.author} (opens in a new tab)</Link>)}</div>}
      <footer className="manual-add-footer"><Button type="button" variant="ghost" disabled={!!working || !form.title.trim() || !form.authorName.trim()} loading={working === 'duplicates'} onClick={checkDuplicates}>Check duplicates</Button><Button type="submit" disabled={!!working} loading={working === 'save'}>Add book</Button></footer>
    </form>}
    {saved && notice && <p role="status" className="text-sm mt-3">{notice}</p>}
  </dialog>;
}
