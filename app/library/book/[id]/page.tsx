"use client";
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useBook } from '@/lib/hooks/useBook';
import { Button } from '@/components/ui/button';
import { CoverPicker } from '@/components/library/cover-picker';
import { BookCover } from '@/components/library/book-cover';
import { EditionCorrection } from '@/components/library/edition-correction';
import { CopyDetails } from '@/components/library/copy-details';
import { ReadingTracker } from '@/components/library/reading-tracker';
import { ReflectionSection } from '@/components/library/reading-reflection';
import { JournalSection } from '@/components/library/reading-journal';
import { BookEditDialog } from '@/components/library/book-edit-dialog';

export default function BookDetailPage() {
  const params = useParams();
  const bookId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const router = useRouter();
  const { book, loading, error, updateBook, deleteBook, refresh } = useBook(bookId ?? null);
  const [editing, setEditing] = useState(false), [saving, setSaving] = useState(false), [confirmDelete, setConfirmDelete] = useState(false);
  async function handleDelete() { const result = await deleteBook(); if (result.success) router.push('/library'); }
  if (loading) return <div className="text-center py-12">Loading...</div>;
  if (!book) return <div className="text-center py-12 text-red-600">{error || 'Not found'}</div>;
  return <div className="max-w-2xl mx-auto px-4 pt-3 pb-6">
    {error && <p role="alert" className="text-red-700 mb-4">{error}</p>}
    <button onClick={() => router.push('/library')} className="text-blue-600 hover:underline mb-4">← Back</button>
    <div className="bg-white dark:bg-gray-800 rounded-lg border p-6">
      <div className="flex gap-6 mb-6"><BookCover url={book.coverUrl} title={book.title} retry /><div><h1 className="text-2xl font-bold">{book.title}</h1><p className="text-lg text-gray-600">by {book.author.name}</p>{book.seriesName && <p className="text-sm text-gray-500 mt-2">📚 {book.seriesName}{book.seriesNumber != null ? ` #${book.seriesNumber}` : ''}</p>}<Button size="sm" variant="secondary" className="mt-3" onClick={() => setEditing(true)}>Edit details</Button></div></div>
      <CoverPicker book={book} onSaved={refresh} />
      <details className="mb-5 border rounded-xl p-4"><summary>Edition correction</summary><EditionCorrection book={book} onSaved={refresh} /></details>
      <CopyDetails key={book.id} book={book} onSaved={refresh} />
      <ReflectionSection key={`reflection:${book.id}`} bookId={book.id} className="mb-5 border rounded-xl p-4" onSaved={refresh} />
      <JournalSection key={`journal:${book.id}`} bookId={book.id} />
      <div className="border rounded-xl p-4 mb-5 space-y-3"><h2 className="font-semibold text-lg">Reading log</h2><ReadingTracker bookId={book.id} status={book.readingStatus ?? 'UNKNOWN'} onChanged={refresh} /></div>
      <label className="block text-sm mb-5">Reading status<select aria-label="Reading status" className="block border rounded-lg px-3 py-2 mt-2 bg-white dark:bg-gray-900" value={book.readingStatus ?? 'UNKNOWN'} disabled={saving} onChange={async event => {
        setSaving(true);
        try { const result = await updateBook({ readingStatus: event.target.value }); if (!result.success) window.alert('Unable to update reading status. Please try again.'); }
        catch { window.alert('Unable to update reading status. Please try again.'); }
        finally { setSaving(false); }
      }}><option value="UNKNOWN">Unknown</option><option value="UNREAD">Unread</option><option value="READING">Currently reading</option><option value="PAUSED">Paused</option><option value="DNF">Did not finish</option><option value="READ">Read</option></select></label>
      <dl className="grid grid-cols-2 gap-4 text-sm">{book.isbn13 && <><dt className="text-gray-500">ISBN-13</dt><dd className="font-mono">{book.isbn13}</dd></>}{book.publisher && <><dt className="text-gray-500">Publisher</dt><dd>{book.publisher}</dd></>}{book.publicationYear && <><dt className="text-gray-500">Year</dt><dd>{book.publicationYear}</dd></>}<dt className="text-gray-500">Source</dt><dd className="capitalize">{book.source.toLowerCase()}</dd></dl>
      <div className="mt-6 pt-4 border-t flex gap-3"><Button onClick={() => setEditing(true)}>Edit</Button><Button variant="danger" onClick={() => setConfirmDelete(true)}>Delete</Button></div>
    </div>
    {editing && <BookEditDialog key={book.id} bookId={book.id} onClose={() => setEditing(false)} onSaved={refresh} />}
    {confirmDelete && <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"><div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-md"><h2 className="text-xl font-bold mb-4">Delete book?</h2><p className="text-gray-600 mb-6">You can undo removal briefly afterward. Undo restores this copy and its reading history.</p><div className="flex gap-3 justify-end"><Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" onClick={handleDelete}>Delete</Button></div></div></div>}
  </div>;
}
