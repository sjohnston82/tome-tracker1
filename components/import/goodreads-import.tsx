'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useCacheOwner } from '@/lib/offline/owner';
import { GoodreadsReadingFields, GoodreadsDetailReport, SavedGoodreadsSource } from './goodreads-reading-details';
import type { GoodreadsDraft, GoodreadsRow } from '@/lib/import/goodreads/model';
import type { GoodreadsReport } from '@/lib/import/goodreads/plan';

const statusNames: Record<string, string> = { READ: 'Read', UNREAD: 'Unread', READING: 'Currently reading', PAUSED: 'Paused', DNF: 'Did not finish', UNKNOWN: 'Unknown' };
async function responseData(response: Response) {
  const data = await response.json().catch(() => { throw new Error('The response could not be read. Preview again to check what is saved.'); });
  if (!response.ok) throw new Error(data.message || 'The Goodreads import could not be completed.');
  return data;
}
export function GoodreadsImport() {
  const owner = useCacheOwner();
  const [draft, setDraft] = useState<GoodreadsDraft | null>(null), [report, setReport] = useState<GoodreadsReport | null>(null);
  const [busy, setBusy] = useState(false), [online, setOnline] = useState(true), [error, setError] = useState(''), [reviewed, setReviewed] = useState(false), [limit, setLimit] = useState(25), [onlyReview, setOnlyReview] = useState(false);
  const controller = useRef<AbortController | null>(null), locked = useRef(false);
  useEffect(() => {
    const life = new AbortController(); controller.current = life; locked.current = false;
    setDraft(null); setReport(null); setError(''); setBusy(false); setReviewed(false); setLimit(25); setOnlyReview(false);
    const connection = () => setOnline(navigator.onLine); connection(); window.addEventListener('online', connection); window.addEventListener('offline', connection);
    return () => { life.abort(); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); };
  }, [owner]);
  const disabled = !owner || !online || busy;
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || disabled || locked.current) return;
    const signal = controller.current?.signal; locked.current = true; setBusy(true); setError(''); setReport(null); setDraft(null); setReviewed(false); setLimit(25); setOnlyReview(false);
    try {
      if (!/\.csv$/i.test(file.name) || file.size > 4_000_000) throw new Error('Choose the original Goodreads CSV export, smaller than 4 MB.');
      const form = new FormData(); form.append('file', file);
      const data = await responseData(await fetch('/api/import/goodreads', { method: 'POST', body: form, signal }));
      if (!signal?.aborted) setDraft(data.draft);
    } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Could not read the Goodreads file.'); }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false); } }
  }
  function edit(row: number, changes: Partial<GoodreadsRow>) {
    setDraft(current => current ? { ...current, rows: current.rows.map(item => item.row === row ? { ...item, ...changes, ...(Object.keys(changes).some(key => ['title', 'authorName', 'isbn', 'destination'].includes(key)) ? { match: null, createSeparate: false } : {}) } : item) } : null);
    setReviewed(false); setError('');
  }
  async function submit(mode: 'preview' | 'apply') {
    const signal = controller.current?.signal;
    if (disabled || locked.current || !draft || signal?.aborted || (mode === 'apply' && (!reviewed || !report?.ready))) return;
    locked.current = true; setBusy(true); setError('');
    try {
      const data = await responseData(await fetch('/api/import/goodreads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mode === 'preview' ? { mode, draft } : { mode, token: report!.token }), signal }));
      if (signal?.aborted) return;
      setReport(data); setReviewed(true);
      if (data.applied) setDraft(null);
    } catch (cause) { if (!signal?.aborted) { setReviewed(false); setError(cause instanceof Error ? cause.message : 'Import could not be confirmed. Preview again before retrying.'); } }
    finally { if (!signal?.aborted) { locked.current = false; setBusy(false); } }
  }
  const visible = (draft?.rows ?? []).filter(row => !onlyReview || report?.rows.find(result => result.row === row.row)?.action === 'review');
  return <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-6">
    <header className="page-heading"><p className="page-kicker">Bring your reading list with you</p><h1>Import from Goodreads</h1><p className="page-subtitle">Upload your export, decide where each book belongs, and preview before saving.</p></header>
    {!owner && <p>Sign in to import your books.</p>}{!online && <p role="status">Reconnect to upload or import. Your choices stay on this screen.</p>}{busy && <p role="status">Checking your Goodreads import…</p>}{error && <p role="alert" className="review-callout text-red-700">{error}</p>}
    <section className="shopping-readiness space-y-3"><h2>Choose your Goodreads export</h2><p className="text-sm">No Goodreads password or account connection is needed. Upload the original CSV without converting it to Excel or JSON.</p><label className="block text-sm font-medium">Goodreads CSV (up to 4 MB, 5,000 rows)<input className="block mt-2 max-w-full" type="file" accept=".csv,text/csv" disabled={disabled} onChange={event => void upload(event)} /></label>
      <details className="text-sm"><summary className="cursor-pointer underline">Where do I get the file?</summary><ol className="list-decimal pl-5 mt-3 space-y-2"><li>Sign in to Goodreads on its website and open <a className="underline" href="https://www.goodreads.com/review/import" target="_blank" rel="noreferrer">My Books → Import and export</a>.</li><li>Choose Export Library, wait for the download link, then download the CSV.</li><li>Upload it here. If the option is missing on your phone, try the desktop website.</li></ol></details>
    </section>
    <section className="review-callout space-y-2"><h2 className="text-lg">Read does not always mean owned</h2><p className="text-sm">Entries marked as Owned Copies in Goodreads start in My library. Unowned Want to Read entries start in Wishlist. Other entries start as Skip, because they could be borrowed or digital books. You can choose Other reading below for borrowed, library or digital books. This never adds an owned physical copy.</p><p className="text-sm">Titles, authors, ISBNs, publishers, publication years, numbered series hints and standard reading statuses are supported. Existing book details, reading history and wishlist notes are preserved. Optional reading details include personal ratings, reviews, private journal notes, custom tags and supplied full finish dates. Partial dates and earlier reread counts stay available for review; no missing history or pages are invented. Existing saved opinions and history are preserved. Unsupported reading statuses start as Unknown.</p></section>
    <SavedGoodreadsSource disabled={disabled} />
    {report && <section className="shopping-check space-y-3" aria-label="Goodreads import report"><h2>{report.applied ? 'Import complete' : reviewed ? 'Your library preview' : 'Preview needs refreshing'}</h2><p>{report.summary.reading ? `${report.summary.reading} new other-reading records · ` : ''}{report.summary.library} new owned books · {report.summary.wishlist} new wishlist books · {report.summary.reused} existing records kept · {report.summary.duplicates} repeated entries · {report.summary.skipped} skipped · {report.summary.review} needing review</p><p className="text-sm">Included physical-book statuses: {Object.entries(report.summary.statuses).map(([key, count]) => `${count} ${statusNames[key]}`).join(' · ')}</p>
      <GoodreadsDetailReport value={report.applied ? report.actualDetails : report.details} applied={report.applied} />
      {report.applied ? <><p role="status">Your import is saved. Only the reviewed books and wishlist entries were added.</p><p className="text-sm">Saved physical-book statuses: {Object.entries(report.actualStatuses ?? {}).map(([key, count]) => `${count} ${statusNames[key]}`).join(' · ')}. Existing statuses may differ from the export because your library values were kept.</p><div className="flex flex-wrap gap-4"><Link className="underline" href="/library">View library</Link><Link className="underline" href="/wishlist">View wishlist</Link></div></> : <><p className="text-sm">Corrections or destination changes require a fresh preview. Matching records are reused; manually corrected details stay as they are.</p><Button disabled={disabled || !reviewed || !report.ready} onClick={() => void submit('apply')}>Confirm Goodreads import</Button></>}
    </section>}
    {draft && <section className="space-y-4" aria-label="Goodreads book rows"><h2>{draft.rows.length} books in {draft.fileName}</h2><p className="text-sm">Choose My library only for physical books you own. Wishlist entries do not increase your owned-book or reading counts. Skipping a row leaves existing records alone.</p>
      <details className="shopping-check"><summary className="cursor-pointer">I haven’t recorded ownership on Goodreads</summary><p className="text-sm my-3">If you own every Read and Currently Reading book in this file, you can include those rows together. Otherwise choose My library individually below. This choice does not include Want to Read or custom shelves.</p><Button variant="secondary" disabled={disabled} onClick={() => { setDraft(current => current ? { ...current, rows: current.rows.map(row => ['read', 'currently-reading'].includes(row.shelf) ? { ...row, destination: 'library', match: null, createSeparate: false } : row) } : null); setReviewed(false); }}>I own all Read / Currently Reading books in this file</Button></details>
      <label className="flex gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={draft.includeReadingDetails !== false} onChange={event => { setDraft(current => current ? { ...current, includeReadingDetails: event.target.checked } : current); setReviewed(false) }} />Import supported ratings, reviews, notes, tags and known finish dates</label>
      {draft.includeReadingDetails !== false && <details className="text-sm"><summary className="cursor-pointer underline">Choose reading details to import</summary><div className="flex flex-wrap gap-4 mt-3">{(['ratings', 'reviews', 'notes', 'tags', 'dates'] as const).map(field => <label key={field} className="flex gap-2"><input type="checkbox" disabled={disabled} checked={draft.detailFields?.[field] !== false} onChange={event => { setDraft(current => current ? { ...current, detailFields: { ratings: true, reviews: true, notes: true, tags: true, dates: true, ...current.detailFields, [field]: event.target.checked } } : current); setReviewed(false) }} />{({ ratings: 'Ratings', reviews: 'Reviews', notes: 'Private notes', tags: 'Custom tags', dates: 'Finish dates' })[field]}</label>)}</div></details>}
      <Button disabled={disabled} onClick={() => void submit('preview')}>Preview against my library and wishlist</Button>
      {report && <label className="flex gap-2 text-sm"><input type="checkbox" checked={onlyReview} onChange={event => { setOnlyReview(event.target.checked); setLimit(25); }} />Show only rows needing review</label>}
      {visible.slice(0, limit).map(row => { const result = report?.rows.find(result => result.row === row.row); return <details className="shopping-check" key={row.row} open={result?.action === 'review'}><summary className="cursor-pointer">Row {row.row}: {row.title || '(missing title)'} — {row.authorName || '(missing author)'} · {row.destination === 'library' ? 'My library' : row.destination === 'reading' ? 'Other reading' : row.destination === 'wishlist' ? 'Wishlist' : 'Skip'}{result ? ` · ${result.action}` : ''}</summary><div className="space-y-3 mt-4"><p className="text-sm">Goodreads shelf: {row.shelf || 'Unknown'}. {row.note}</p>{result?.messages.map(message => <p className="text-sm text-amber-700" key={message}>{message}</p>)}
        <label className="block text-sm">Destination for row {row.row}<select className="block w-full border rounded-lg p-2 mt-1" value={row.destination} disabled={disabled} onChange={event => edit(row.row, { destination: event.target.value as GoodreadsRow['destination'] })}><option value="library">My library — I own this physical book</option><option value="reading">Other reading — borrowed, library or digital; no physical copy</option><option value="wishlist">Wishlist — I want to find this book</option><option value="skip">Skip — leave out of this import</option></select></label>
        {row.destination !== 'skip' && <><div className="grid sm:grid-cols-2 gap-3">{(['title', 'authorName', 'isbn', 'publicationYear', 'publisher', 'seriesName', 'seriesNumber'] as const).map(field => <label className="text-sm" key={field}>{({ title: 'Title', authorName: 'Author', isbn: 'ISBN', publicationYear: 'Publication year', publisher: 'Publisher', seriesName: 'Series', seriesNumber: 'Series number' })[field]} row {row.row}<input className="block w-full border rounded-lg p-2" disabled={disabled} value={row[field]} onChange={event => edit(row.row, { [field]: event.target.value })} /></label>)}</div>
          {row.destination === 'reading' && <div className="flex flex-wrap gap-3"><label className="text-sm">Reading format row {row.row}<select className="block border rounded-lg p-2" value={row.readingFormat ?? 'PRINT'} disabled={disabled} onChange={event => edit(row.row, { readingFormat: event.target.value as GoodreadsRow['readingFormat'] })}><option value="PRINT">Print</option><option value="EBOOK">Ebook</option><option value="AUDIO">Audiobook</option></select></label><label className="text-sm">Access row {row.row}<select className="block border rounded-lg p-2" value={row.readingAccess ?? 'LIBRARY'} disabled={disabled} onChange={event => edit(row.row, { readingAccess: event.target.value as GoodreadsRow['readingAccess'] })}><option value="LIBRARY">Library loan</option><option value="BORROWED">Borrowed</option><option value="DIGITAL">Digital access</option></select></label></div>}
          {['library','reading'].includes(row.destination) && <GoodreadsReadingFields row={row} disabled={disabled} onChange={readingDetails => edit(row.row, { readingDetails })} />}
          {['library','reading'].includes(row.destination) && <label className="block text-sm">Reading status row {row.row}<select className="block w-full border rounded-lg p-2" disabled={disabled} value={row.readingStatus} onChange={event => edit(row.row, { readingStatus: event.target.value })}>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
          {!!result?.candidates.length && row.destination === 'library' && <label className="block text-sm">Existing copy for row {row.row}<select className="block w-full border rounded-lg p-2" disabled={disabled} value={row.match ?? ''} onChange={event => edit(row.row, { match: event.target.value || null, createSeparate: false })}><option value="">Automatic match / review</option>{result.candidates.map(book => <option key={book.id} value={book.id}>{book.title} — {book.authorName} ({statusNames[book.readingStatus]})</option>)}</select></label>}
          {row.destination === 'library' && !!result && <label className="flex gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={row.createSeparate} onChange={event => edit(row.row, { createSeparate: event.target.checked, match: null })} />This is a separate physical edition. Add it separately if the ISBN is not already owned.</label>}
        </>}
      </div></details>; })}
      {visible.length > limit && <Button variant="secondary" onClick={() => setLimit(value => value + 25)}>Show more ({visible.length - limit} remaining)</Button>}
      <Button disabled={disabled} onClick={() => void submit('preview')}>Refresh Goodreads preview</Button>
    </section>}
  </div>;
}
