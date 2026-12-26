'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EditorDialog } from '@/components/ui/editor-dialog';
import { reviewPresentation } from '@/lib/review/presentation';
import type { ReviewAction, ReviewItem } from '@/lib/review/types';

export type ReviewExtra = { value?: number; candidateId?: string };
export function MetadataReviewDialog({ item, busy, error, onClose, onAction }: {
  item: ReviewItem; busy: boolean; error: string; onClose: () => void;
  onAction: (item: ReviewItem, action: ReviewAction, extra?: ReviewExtra) => Promise<boolean>;
}) {
  const copy = reviewPresentation(item);
  const [confirm, setConfirm] = useState<ReviewAction | null>(null);
  const [year, setYear] = useState(''), [candidate, setCandidate] = useState('');
  const disabled = busy || !!error;
  const chosen = item.candidates.find(record => record.id === candidate);
  return <EditorDialog title={item.title} subtitle={item.author || 'Collection review'} className="metadata-review-dialog" dirty={!!year || !!candidate} busy={busy} onClose={onClose}>
    <div className="space-y-5">
      {error && <p role="alert" className="text-red-700">{error} Close this review and refresh the list before trying again.</p>}
      <p className="review-ownership">{item.ownership}</p>
      <section aria-label="Why this is here" className="space-y-2"><h3 className="font-semibold text-lg">{copy.title}</h3><p>{copy.why}</p></section>
      {item.blocking && <p className="review-callout">This needs checking before the saved import can continue. Your current library still works.</p>}
      {item.resolved && <p className="review-callout">You chose to keep your saved details. Reopen this question if you want to reconsider.</p>}
      {item.source && <p className="text-sm text-gray-500">Import file: {item.source}</p>}
      {copy.compare ? <dl className="review-comparison"><div><dt>{copy.currentLabel}</dt><dd>{item.current}</dd></div>{item.proposed !== null && <div><dt>{copy.proposedLabel}</dt><dd>{item.proposed}</dd></div>}</dl> : <section className="review-callout space-y-2"><h3 className="font-semibold">What the import recorded</h3><p className="text-sm">{item.message}</p></section>}
      <section aria-label="What changes" className="review-callout space-y-2"><h3 className="font-semibold">What happens if I change it?</h3><p className="text-sm">{copy.effect}</p></section>
      {!confirm && <>
        <div className="flex flex-wrap gap-3">
          {item.actions.includes('keep') && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => void onAction(item, 'keep')}>{copy.keepLabel}</Button>}
          {item.actions.includes('source') && <Button size="sm" disabled={disabled} onClick={() => setConfirm('source')}>{copy.sourceLabel}…</Button>}
          {item.actions.includes('confirm') && <Button size="sm" disabled={disabled} onClick={() => setConfirm('confirm')}>This order is correct…</Button>}
          {item.actions.includes('reopen') && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => void onAction(item, 'reopen')}>Reopen question</Button>}
        </div>
        {item.actions.includes('keep') && <p className="text-sm text-gray-500">Keeping your saved details clears this question without editing the book. You can find it again under Reviewed.</p>}
        {item.actions.includes('pin') && <div className="space-y-3"><label className="block text-sm">Which saved record matches this row?<select className="block border rounded-lg p-2 mt-1 w-full bg-white dark:bg-gray-900" value={candidate} disabled={disabled} onChange={event => setCandidate(event.target.value)}><option value="">Choose a saved record…</option>{item.candidates.map(book => <option key={book.id} value={book.id}>{book.title} — {book.author}{book.description ? ` · ${book.description}` : ''}</option>)}</select></label><p className="text-sm text-gray-500">If you cannot tell the copies apart, open their details and compare them with your physical copy. You can leave this question for later.</p><ul className="text-sm space-y-2">{item.candidates.filter(book => book.href).map(book => <li key={book.id}><Link href={book.href!} className="underline">{book.title} — {book.description || book.author}</Link></li>)}</ul><Button size="sm" disabled={disabled || !chosen} onClick={() => setConfirm('pin')}>Link this existing record…</Button></div>}
        {item.actions.includes('year') && <details className="review-extra"><summary>{item.proposed === null ? 'I know the publication year' : 'Enter a different year'}</summary><form className="flex flex-wrap items-end gap-3 mt-4" onSubmit={event => { event.preventDefault(); setConfirm('year'); }}><Input label="Verified publication year" type="number" min={1} max={9999} step={1} required value={year} onChange={event => setYear(event.target.value)} disabled={disabled} /><Button type="submit" size="sm" disabled={disabled}>Review year change</Button></form></details>}
      </>}
      {confirm && <section aria-label="Confirm correction" className="review-confirm space-y-3">
        <h3 className="font-semibold">{confirm === 'pin' ? 'Link this import row?' : confirm === 'confirm' ? 'Mark this order as checked?' : 'Save this correction?'}</h3>
        <p>{confirm === 'pin' ? `Link this row to “${chosen?.title}” by ${chosen?.author}${chosen?.description ? ` (${chosen.description})` : ''}? Its metadata and reading history will be preserved.` : confirm === 'confirm' ? `Keep “${item.current}” and mark it as verified.` : `Change “${item.current}” to “${confirm === 'year' ? year : item.proposed}”.`}</p>
        <p className="text-sm">{copy.effect}</p>
        <div className="flex flex-wrap gap-3"><Button size="sm" disabled={disabled} onClick={() => void onAction(item, confirm, confirm === 'pin' ? { candidateId: candidate } : confirm === 'year' ? { value: Number(year) } : undefined)}>Confirm change</Button><Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirm(null)}>Go back</Button></div>
      </section>}
      {copy.compare && <details className="review-extra"><summary>Original import note</summary><p className="mt-3 text-sm">{item.message}</p></details>}
      <footer className="manual-add-footer"><Link href={item.href} className="text-sm underline">{item.linkLabel}</Link><Button size="sm" variant="secondary" disabled={busy} onClick={event => event.currentTarget.closest('dialog')?.querySelector<HTMLButtonElement>('.filter-close')?.click()}>Leave for later</Button></footer>
    </div>
  </EditorDialog>;
}
