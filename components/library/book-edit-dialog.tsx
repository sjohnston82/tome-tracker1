'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EditorDialog } from '@/components/ui/editor-dialog';
import { updateBookSchema } from '@/lib/books/validation';
import { extractIsbnFromBarcode } from '@/lib/books/isbn';
import { useBookFormState } from './book-surface-state';

type Book = { id: string; title: string; author: { name: string }; updatedAt: string; isbn13?: string | null; readingStatus?: string; shelfLocation?: string | null; publisher?: string | null; publicationYear?: number | null; seriesName?: string | null; seriesNumber?: number | null; tags?: string[]; genres?: string[] };
const draftFor = (book: Book) => ({ title: book.title, authorName: book.author.name, isbn13: book.isbn13 ?? '', readingStatus: book.readingStatus ?? 'UNKNOWN', shelfLocation: book.shelfLocation ?? '', publisher: book.publisher ?? '', publicationYear: book.publicationYear == null ? '' : String(book.publicationYear), seriesName: book.seriesName ?? '', seriesNumber: book.seriesNumber == null ? '' : String(book.seriesNumber), tags: (book.tags ?? []).join(', '), genres: (book.genres ?? []).join(', ') });
type Draft = ReturnType<typeof draftFor>;

export function BookEditDialog({ bookId, onClose, onSaved, embedded = false }: { bookId: string; onClose: () => void; onSaved: () => void | Promise<void>; embedded?: boolean }) {
  const [book, setBook] = useState<Book | null>(null), [form, setForm] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [saved, setSaved] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [discard, setDiscard] = useState(false);
  const lock = useRef(false), success = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setBook(null); setForm(null); setError(''); setSaved(false);
    void (async () => {
      try {
        const response = await fetch(`/api/books/${bookId}`, { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(data.message || 'Could not load this book.');
        setBook(data.book); setForm(draftFor(data.book));
      } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load this book.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [bookId]);
  useEffect(() => { if (saved) success.current?.focus(); }, [saved]);
  const original = book ? draftFor(book) : null;
  const dirty = !!form && !!original && Object.keys(form).some(key => form[key as keyof Draft] !== original[key as keyof Draft]);
  useBookFormState(!saved && dirty, saving);
  function change(field: keyof Draft, value: string) { setForm(previous => previous ? { ...previous, [field]: value } : previous); setError(''); }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!book || !form || !original || lock.current || !dirty) return;
    const changes: Record<string, unknown> = {};
    for (const key of Object.keys(form) as (keyof Draft)[]) {
      if (form[key] === original[key]) continue;
      const value = form[key].trim();
      if (key === 'isbn13') { const isbn = value ? extractIsbnFromBarcode(value) : null; if (value && !isbn) { setError('Enter a valid ISBN-10 or ISBN-13, or leave ISBN blank.'); return; } changes[key] = isbn; }
      else if (key === 'tags' || key === 'genres') changes[key] = value.split(',').map(part => part.trim()).filter(Boolean);
      else if (key === 'publicationYear' || key === 'seriesNumber') changes[key] = value ? Number(value) : null;
      else if (key === 'title' || key === 'authorName' || key === 'readingStatus') changes[key] = value;
      else changes[key] = value || null;
    }
    const input = updateBookSchema.safeParse({ ...changes, expectedUpdatedAt: book.updatedAt });
    if (!input.success) { const issue = input.error.issues[0]; setError(`${issue.path.join(' ')}: ${issue.message}`); return; }
    lock.current = true; setSaving(true); setError('');
    try {
      const response = await fetch(`/api/books/${book.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input.data) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Changes could not be saved. Your edits are still here.');
      setBook(data.book); setForm(draftFor(data.book)); setSaved(true);
      void Promise.resolve().then(onSaved).catch(() => setNotice('Changes saved. Refresh your library to see the latest details.'));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Changes could not be saved. Your edits are still here.'); }
    finally { lock.current = false; setSaving(false); }
  }
  const content = <>
    {discard && <section className="space-y-4" aria-label="Unsaved book edits"><h3>Discard your changes?</h3><p>Your unsaved edits will be lost.</p><div className="flex gap-3"><Button type="button" autoFocus variant="secondary" onClick={() => setDiscard(false)}>Keep editing</Button><Button type="button" variant="danger" onClick={onClose}>Discard changes</Button></div></section>}
    <div hidden={discard}>
    {loading ? <p role="status">Loading book details…</p> : saved ? <section className="space-y-4"><p ref={success} tabIndex={-1} role="status">Your changes were saved.</p>{notice && <p>{notice}</p>}<Button type="button" onClick={onClose}>Done</Button></section> : form ? <form onSubmit={save} className="space-y-4" onInvalidCapture={event => { (event.target as HTMLElement).closest('details')?.setAttribute('open', ''); }}>
      <fieldset disabled={saving} className="space-y-4">
        <Input autoFocus label="Title" required maxLength={500} value={form.title} onChange={event => change('title', event.target.value)} />
        <Input label="Author" required maxLength={200} value={form.authorName} onChange={event => change('authorName', event.target.value)} />
        <label className="manual-status">Reading status<select value={form.readingStatus} onChange={event => change('readingStatus', event.target.value)}><option value="UNKNOWN">Unknown</option><option value="UNREAD">Unread</option><option value="READING">Currently reading</option><option value="PAUSED">Paused</option><option value="DNF">Did not finish</option><option value="READ">Read</option></select></label>
        <Input label="Shelf location" placeholder="Living room → Shelf 3" maxLength={200} value={form.shelfLocation} onChange={event => change('shelfLocation', event.target.value)} />
        <details className="manual-more"><summary>More details</summary><div className="manual-details-grid">
          <Input label="ISBN" value={form.isbn13} onChange={event => change('isbn13', event.target.value)} />
          <Input label="Publisher" maxLength={200} value={form.publisher} onChange={event => change('publisher', event.target.value)} />
          <Input label="Publication year" type="number" min={1000} max={2100} step={1} value={form.publicationYear} onChange={event => change('publicationYear', event.target.value)} />
          <Input label="Series" maxLength={200} value={form.seriesName} onChange={event => change('seriesName', event.target.value)} />
          <Input label="Series #" type="number" step="any" value={form.seriesNumber} onChange={event => change('seriesNumber', event.target.value)} />
          <Input label="Tags (comma separated)" value={form.tags} onChange={event => change('tags', event.target.value)} />
          <Input label="Genres (comma separated)" value={form.genres} onChange={event => change('genres', event.target.value)} />
        </div></details>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <footer className="manual-add-footer"><Button type="button" variant="secondary" disabled={saving} onClick={event => { if (embedded && dirty) setDiscard(true); else if (dirty) event.currentTarget.closest('dialog')?.querySelector<HTMLButtonElement>('.filter-close')?.click(); else onClose(); }}>Cancel</Button><Button type="submit" loading={saving} disabled={saving || !dirty}>Save changes</Button></footer>
    </form> : <div className="space-y-4"><p role="alert">{error || 'Book not found.'}</p><Button type="button" variant="secondary" onClick={onClose}>Close</Button></div>}
    </div>
  </>;
  return embedded ? content : <EditorDialog title="Edit book" subtitle={book?.title ?? 'Book details'} dirty={!saved && dirty} busy={saving} onClose={onClose}>{content}</EditorDialog>;
}
