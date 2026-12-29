'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorDialog } from '@/components/ui/editor-dialog';
import { Button } from '@/components/ui/button';
import { useBook } from '@/lib/hooks/useBook';
import { BookSurfaceState, type BookFormState } from './book-surface-state';
import { BookCover } from './book-cover';
import { BookEditDialog } from './book-edit-dialog';
import { CopyDetails } from './copy-details';
import { CoverPicker } from './cover-picker';
import { ReadingTracker } from './reading-tracker';
import { ReflectionSection } from './reading-reflection';
import { EditionCorrection } from './edition-correction';
import { JournalSection } from './reading-journal';

export function BookDetailsDialog({ bookId, initialEdit = false, onClose, onChanged, fallbackFocus }: { bookId: string; initialEdit?: boolean; onClose: () => void; onChanged: () => void | Promise<void>; fallbackFocus?: () => void }) {
  const { book, loading, error, deleteBook, refresh } = useBook(bookId);
  const [editing, setEditing] = useState(initialEdit), [removing, setRemoving] = useState(false), [confirmDelete, setConfirmDelete] = useState(false);
  const [forms, setForms] = useState<Record<string, BookFormState>>({});
  const [actionError, setActionError] = useState('');
  const [readingOpen, setReadingOpen] = useState<boolean | null>(null);
  const removeLock = useRef(false), heading = useRef<HTMLHeadingElement>(null);
  const dirty = Object.values(forms).some(form => form.dirty), busy = removing || Object.values(forms).some(form => form.busy);
  const report = useCallback((id: string, state: BookFormState | null) => setForms(previous => {
    if (state === null) { if (!(id in previous)) return previous; const next = { ...previous }; delete next[id]; return next; }
    if (previous[id]?.dirty === state.dirty && previous[id]?.busy === state.busy) return previous;
    return { ...previous, [id]: state };
  }), []);
  const changed = useCallback(async () => { await refresh(); await onChanged(); }, [refresh, onChanged]);
  useEffect(() => { if (!loading && !editing) heading.current?.focus(); }, [loading, editing]);
  async function remove() {
    if (removeLock.current || dirty || busy) return;
    removeLock.current = true; setRemoving(true); setActionError('');
    try {
      const result = await deleteBook();
      if (!result.success) { setActionError('The book could not be removed. Refresh its details and try again.'); return; }
      try { await onChanged(); } finally { onClose(); }
    } catch { setActionError('Could not remove this book. Please check your connection.'); }
    finally { removeLock.current = false; setRemoving(false); }
  }
  return <EditorDialog title={editing ? 'Edit book' : 'Book details'} subtitle={editing ? book?.title : undefined} className="book-details-dialog" dirty={dirty} busy={busy} onClose={onClose} fallbackFocus={fallbackFocus}>
    <BookSurfaceState.Provider value={report}>
      {editing ? <BookEditDialog key={bookId} bookId={bookId} embedded onClose={() => setEditing(false)} onSaved={changed} /> : null}
      <div hidden={editing}>
        {loading ? <p role="status">Loading book details…</p> : !book ? <div className="space-y-3"><p role="alert">{error || 'This book could not be loaded.'}</p><Button type="button" variant="secondary" onClick={() => void refresh()}>Retry loading details</Button></div> : <>
          {(error || actionError) && <p role="alert" className="text-sm text-red-700 mb-4">{actionError || error}</p>}
          <div className="book-details-summary"><BookCover url={book.coverUrl} title={book.title} retry /><div><h3 ref={heading} tabIndex={-1}>{book.title}</h3><p className="book-details-author">{book.author.name}</p>{book.seriesName && <p className="book-details-series">{book.seriesName}{book.seriesNumber != null ? ` #${book.seriesNumber}` : ''}</p>}<p className="book-details-status">{{ READ: 'Read', UNREAD: 'Unread', READING: 'Currently reading', PAUSED: 'Paused', DNF: 'Did not finish', UNKNOWN: 'Unknown' }[book.readingStatus as string] ?? 'Unknown'}</p><Button type="button" size="sm" variant="secondary" disabled={dirty || busy} onClick={() => setEditing(true)}>Edit details</Button></div></div>
          {(dirty || busy) && <p role="status" className="text-sm mb-4">Save or cancel your current changes before editing other book details.</p>}
          <details className="book-details-section" open={readingOpen ?? book.readingStatus === 'READING'} onToggle={event => setReadingOpen(event.currentTarget.open)}><summary>Reading progress &amp; history</summary><div className="book-details-section-content"><ReadingTracker key={book.id} bookId={book.id} status={book.readingStatus ?? 'UNKNOWN'} onChanged={changed} /></div></details>
          <details className="book-details-section"><summary>Your copy &amp; lending</summary><CopyDetails key={book.id} book={book} onSaved={changed} /></details>
          <ReflectionSection className="book-details-section" bookId={book.id} onSaved={changed} />
          <JournalSection bookId={book.id} />
          <details className="book-details-section"><summary>Book information</summary><dl className="book-details-metadata">
            {book.isbn13 && <><dt>ISBN</dt><dd>{book.isbn13}</dd></>}{book.publisher && <><dt>Publisher</dt><dd>{book.publisher}</dd></>}{book.publicationYear && <><dt>Publication year</dt><dd>{book.publicationYear}</dd></>}{!!book.tags?.length && <><dt>Tags</dt><dd>{book.tags.join(', ')}</dd></>}{!!book.genres?.length && <><dt>Genres</dt><dd>{book.genres.join(', ')}</dd></>}{book.source && <><dt>Added via</dt><dd className="capitalize">{book.source.toLowerCase()}</dd></>}
          </dl></details>
          <details className="book-details-section"><summary>Edition correction</summary><div className="book-details-section-content"><EditionCorrection key={book.id} book={book} onSaved={changed} /></div></details>
          <details className="book-details-section"><summary>Cover options</summary><div className="book-details-section-content"><CoverPicker key={book.id} book={book} onSaved={changed} /></div></details>
          <details className="book-details-section"><summary>More actions</summary><div className="book-details-section-content space-y-3">{confirmDelete ? <section aria-label="Remove book" className="space-y-3"><h3>Remove this book?</h3><p className="text-sm">You can undo removal briefly afterward, including its reading history.</p><div className="flex flex-wrap gap-3"><Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep book</Button><Button type="button" variant="danger" disabled={dirty || busy} loading={removing} onClick={remove}>Confirm removal</Button></div></section> : <Button type="button" variant="danger" disabled={dirty || busy} onClick={() => setConfirmDelete(true)}>Remove from library</Button>}</div></details>
          <footer className="book-details-footer"><Link href={`/library/book/${book.id}`} target="_blank" rel="noopener noreferrer">Open full page <span className="sr-only">in a new tab</span>↗</Link></footer>
        </>}
      </div>
    </BookSurfaceState.Provider>
  </EditorDialog>;
}
