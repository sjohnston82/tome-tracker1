"use client";
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { captureWishlist } from '@/lib/wishlist/capture';
import type { WishlistInput } from '@/lib/wishlist/validation';
export function QuickCapture({ disabled, onSave }: { disabled: boolean; onSave: (input: WishlistInput) => Promise<boolean> }) {
  const [value, setValue] = useState(''), [author, setAuthor] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const lock = useRef(false);
  return <section aria-label="Quick wishlist capture" className="wishlist-search border p-5 space-y-3"><h2 className="text-xl font-semibold">Remember a book</h2><p className="text-sm text-gray-500">Save a title, “title by author”, ISBN, or book link now. Find its cover and check the details later.</p><form className="space-y-3" onSubmit={async event => {
    event.preventDefault(); if (lock.current || disabled) return;
    setError(''); let input: WishlistInput;
    try { input = captureWishlist(value, author); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Check the book or link.'); return; }
    lock.current = true; setBusy(true);
    try { if (await onSave(input)) { setValue(''); setAuthor(''); } } finally { lock.current = false; setBusy(false); }
  }}><Input label="Book title or link" value={value} onChange={event => setValue(event.target.value)} required maxLength={500} disabled={disabled || busy} placeholder="The Dispossessed by Ursula K. Le Guin, or paste a link…" /><details><summary className="cursor-pointer text-sm">Add an author (optional)</summary><Input label="Quick capture author" value={author} onChange={event => setAuthor(event.target.value)} maxLength={500} disabled={disabled || busy} /></details>{error && <p role="alert">{error}</p>}<Button type="submit" disabled={disabled} loading={busy}>Save for later</Button></form></section>;
}
