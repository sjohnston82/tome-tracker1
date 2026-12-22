"use client";
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { BookCover } from '@/components/library/book-cover';
import { WishlistCoverOptions } from '@/components/wishlist/cover-options';
import { wishlistInput, type WishlistInput } from '@/lib/wishlist/validation';
import type { ShoppingItem } from '@/lib/shopping/model';
export function PurchaseReview({ item, disabled, busy, onSave, onCancel }: { item: ShoppingItem; disabled: boolean; busy: boolean; onSave: (input: WishlistInput) => Promise<boolean>; onCancel: () => void }) {
  const [input, setInput] = useState<WishlistInput>({ title: item.title, authorName: item.authorName, isbn13: item.isbn13, publicationYear: item.publicationYear, coverUrl: item.wishlist ? item.coverUrl : null, note: item.note });
  const [error, setError] = useState('');
  return <section aria-label="Review your purchased copy" className="shopping-review space-y-4 scroll-mt-24">
    <h2>Found a copy? Check your edition.</h2><p>Confirming adds one physical book as Unread.{item.wishlist && ' This also removes it from your wishlist.'} Series links are preserved. Covers and publication years may differ between editions. If this list changes, cancel the review, refresh, and choose Bought it again.</p>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <form className="space-y-4" onSubmit={async event => { event.preventDefault(); const parsed = wishlistInput.safeParse(input); if (!parsed.success) { setError(parsed.error.issues[0].message); return; } setError(''); await onSave(parsed.data); }}>
      <div className="grid sm:grid-cols-2 gap-3"><Input label="Title of your copy" required maxLength={500} disabled={disabled} value={input.title} onChange={event => setInput({ ...input, title: event.target.value })} /><Input label="Author of your copy" required maxLength={500} disabled={disabled} value={input.authorName} onChange={event => setInput({ ...input, authorName: event.target.value })} /><Input label="ISBN of your copy (optional)" maxLength={32} disabled={disabled} value={input.isbn13 ?? ''} onChange={event => setInput({ ...input, isbn13: event.target.value || null })} /><Input label="Publication year of your copy (optional)" type="number" min={-10000} max={10000} disabled={disabled} value={input.publicationYear ?? ''} onChange={event => setInput({ ...input, publicationYear: event.target.value ? Number(event.target.value) : null })} /></div>
      {input.coverUrl && <div className="flex gap-4 items-center"><BookCover url={input.coverUrl} title={input.title} thumbnail /><button type="button" disabled={disabled} className="underline text-sm" onClick={() => setInput({ ...input, coverUrl: null })}>Clear selected cover</button></div>}
      {!input.coverUrl && item.coverUrl && <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={false} onChange={() => setInput({ ...input, coverUrl: item.coverUrl })} />Use the shopping reference cover for my copy</label>}
      <WishlistCoverOptions title={input.title} author={input.authorName} isbn={input.isbn13} hasCover={!!input.coverUrl} disabled={disabled} onSelect={coverUrl => setInput({ ...input, coverUrl })} />
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={disabled} loading={busy}>Confirm purchase</Button><Button type="button" disabled={busy} variant="secondary" onClick={onCancel}>Cancel</Button></div>
    </form>
  </section>;
}
