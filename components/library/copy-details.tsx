'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoanHistory } from './loan-history';
import { useUndo } from './undo-provider';
import { useBookFormState } from './book-surface-state';
type Book = { id: string; updatedAt: string; shelfLocation?: string | null; format?: string | null; condition?: string | null; purchasePrice?: number | null; currency?: string | null; personalNotes?: string | null; loanedTo?: string | null; loanedAt?: string | null; loanDueOn?: string | null };
export function CopyDetails({ book, onSaved }: { book: Book; onSaved: () => Promise<void> }) {
  const { offerUndo } = useUndo();
  const [version, setVersion] = useState(book.updatedAt);
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [form, setForm] = useState({ shelfLocation: '', format: '', condition: '', price: '', currency: 'USD', personalNotes: '', loanedTo: '', loanedAt: '', loanDueOn: '' });
  const [original, setOriginal] = useState('');
  useBookFormState(editing && JSON.stringify(form) !== original, busy);
  useEffect(() => { setEditing(false); setError(''); }, [book.id]);
  function start() {
    setVersion(book.updatedAt);
    const draft = { shelfLocation: book.shelfLocation ?? '', format: book.format ?? '', condition: book.condition ?? '', price: book.purchasePrice == null ? '' : (book.purchasePrice / 100).toFixed(2), currency: book.currency ?? 'USD', personalNotes: book.personalNotes ?? '', loanedTo: book.loanedTo ?? '', loanedAt: book.loanedAt?.slice(0, 10) ?? '', loanDueOn: book.loanDueOn ?? '' };
    setForm(draft); setOriginal(JSON.stringify(draft)); setError(''); setEditing(true);
  }
  return <section className="copy-details border rounded-xl p-4 my-5 space-y-3" aria-label="Your copy"><div className="flex justify-between items-center gap-3"><h2 className="text-lg">Your copy</h2>{!editing && <Button variant="secondary" size="sm" onClick={start}>Edit copy details</Button>}</div>
    {book.loanedTo && <p className="loan-badge">On loan to {book.loanedTo}{book.loanedAt ? ` · ${book.loanedAt.slice(0, 10)}` : ''}{book.loanDueOn ? ` · Return by ${book.loanDueOn}` : ''}</p>}
    {!editing ? <dl className="text-sm space-y-2"><div><dt className="text-gray-500">Shelf location</dt><dd>{book.shelfLocation || 'Not set'}</dd></div>{(book.format || book.condition) && <div><dt className="text-gray-500">Edition and condition</dt><dd>{[book.format, book.condition].filter(Boolean).join(' · ')}</dd></div>}{book.purchasePrice != null && <div><dt className="text-gray-500">Purchase price</dt><dd>{book.currency} {(book.purchasePrice / 100).toFixed(2)}</dd></div>}{book.personalNotes && <div><dt className="text-gray-500">Personal notes</dt><dd className="whitespace-pre-wrap break-words">{book.personalNotes}</dd></div>}</dl> : <form className="space-y-3" onSubmit={async event => {
      event.preventDefault(); if (busy) return; setBusy(true); setError('');
      try {
        if (form.price && !/^\d{1,7}(?:\.\d{1,2})?$/.test(form.price)) throw new Error('Enter a price with at most two decimal places.');
        const response = await fetch('/api/library/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'patch', books: [{ id: book.id, updatedAt: version }], changes: { shelfLocation: form.shelfLocation.trim() || null, format: form.format || null, condition: form.condition || null, purchasePrice: form.price ? Math.round(Number(form.price) * 100) : null, currency: form.price ? form.currency.toUpperCase() : null, personalNotes: form.personalNotes.trim() || null, loanedTo: form.loanedTo.trim() || null, loanedAt: form.loanedTo.trim() && form.loanedAt ? form.loanedAt : null, loanDueOn: form.loanedTo.trim() && form.loanDueOn ? form.loanDueOn : null } }) });
        const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Copy details could not be saved.');
        offerUndo(data.undo, 'Copy details saved.'); setEditing(false); setForm({ shelfLocation: '', format: '', condition: '', price: '', currency: 'USD', personalNotes: '', loanedTo: '', loanedAt: '', loanDueOn: '' }); await onSaved();
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save.'); } finally { setBusy(false); }
    }}>
      <Input label="Shelf location" placeholder="Living room → Shelf 3" maxLength={200} value={form.shelfLocation} onChange={e => setForm({ ...form, shelfLocation: e.target.value })} />
      <div className="grid sm:grid-cols-2 gap-3"><label className="text-sm">Format<select value={form.format} onChange={e => setForm({ ...form, format: e.target.value })} className="block border rounded-lg p-2 w-full"><option value="">Not set</option>{['Paperback', 'Hardcover', 'Mass-market paperback', 'Leather-bound', 'Other'].map(value => <option key={value}>{value}</option>)}</select></label><label className="text-sm">Condition<select value={form.condition} onChange={e => setForm({ ...form, condition: e.target.value })} className="block border rounded-lg p-2 w-full"><option value="">Not set</option>{['New', 'Like new', 'Good', 'Fair', 'Poor'].map(value => <option key={value}>{value}</option>)}</select></label><Input label="Purchase price" type="number" min="0" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /><Input label="Currency (three-letter code)" minLength={3} maxLength={3} value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value.toUpperCase() })} /></div>
      <label className="block text-sm">Personal notes<textarea className="block w-full border rounded-lg p-3 mt-1" maxLength={5000} rows={3} value={form.personalNotes} onChange={e => setForm({ ...form, personalNotes: e.target.value })} /></label>
      <fieldset className="border rounded-lg p-3 space-y-3"><legend className="px-1 text-sm">Lending</legend><Input label="Borrower" maxLength={200} value={form.loanedTo} onChange={e => setForm({ ...form, loanedTo: e.target.value })} /><Input label="Date lent" type="date" disabled={!form.loanedTo.trim()} value={form.loanedAt} onChange={e => setForm({ ...form, loanedAt: e.target.value })} /><Input label="Return deadline (optional)" type="date" disabled={!form.loanedTo.trim()} value={form.loanDueOn} onChange={e => setForm({ ...form, loanDueOn: e.target.value })} /><button type="button" className="text-sm underline" onClick={() => setForm({ ...form, loanedTo: '', loanedAt: '', loanDueOn: '' })}>Mark returned (save to confirm)</button></fieldset>
      {error && <p role="alert" className="text-red-700">{error}</p>}<div className="flex gap-3"><Button type="submit" loading={busy}>Save copy details</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</Button></div>
    </form>}
    <LoanHistory bookId={book.id} changedAt={book.updatedAt} />
  </section>;
}
