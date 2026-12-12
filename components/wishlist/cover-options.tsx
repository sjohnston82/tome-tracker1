'use client';
import { useEffect, useState } from 'react';
import { BookCover } from '@/components/library/book-cover';
import { Button } from '@/components/ui/button';
import { allowedCoverURL } from '@/lib/metadata/offline-cover-url';
import { coverLanguageLabel } from '@/lib/metadata/cover-language';
import type { CoverOption } from '@/lib/metadata/cover-options';
type Query = { title: string; author: string; isbn?: string; run: number };
export function WishlistCoverOptions({ title, author, isbn, hasCover, disabled, onSelect }: { title: string; author: string; isbn: string | null; hasCover: boolean; disabled: boolean; onSelect: (url: string) => void }) {
  const [query, setQuery] = useState<Query | null>(() => !hasCover && title.trim() ? { title, author, isbn: isbn ?? undefined, run: 0 } : null);
  const [options, setOptions] = useState<CoverOption[]>([]), [warnings, setWarnings] = useState<string[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (!query || disabled) return;
    const controller = new AbortController(); setLoading(true); setError(''); setOptions([]); setWarnings([]);
    void (async () => {
      try {
        const params = new URLSearchParams({ title: query.title, author: query.author, ...(query.isbn ? { isbn: query.isbn } : {}) });
        const response = await fetch(`/api/wishlist/covers?${params}`, { signal: controller.signal }); const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not load cover options.');
        if (!controller.signal.aborted) { setOptions((data.options ?? []).filter((option: CoverOption) => allowedCoverURL(option.url))); setWarnings(data.warnings ?? []); }
      } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load cover options.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [query, disabled]);
  return <div className="space-y-3">
    <Button type="button" variant="secondary" disabled={disabled || !title.trim() || loading} onClick={() => setQuery({ title, author, isbn: isbn ?? undefined, run: (query?.run ?? 0) + 1 })}>Find cover options</Button>
    {loading && <p role="status">Finding cover options… You can save without a cover and choose one later.</p>}
    {error && <p role="alert">{error}</p>}
    {warnings.map(warning => <p key={warning} className="text-sm text-gray-500">{warning}</p>)}
    {query && !loading && !error && !options.length && <p className="text-sm text-gray-500">No cover options found. You can still save this book without a picture.</p>}
    {!!options.length && <><p className="text-sm text-gray-500">Choose a reference cover. English editions appear first when known; thrift-store editions may look different.</p><ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">{options.map(option => <li key={option.url}><button type="button" disabled={disabled} className="w-full text-left border rounded-lg p-2 space-y-2 hover:border-blue-500" aria-label={`Use cover: ${option.title}, ${option.source}, ${coverLanguageLabel(option.language)}`} onClick={() => { onSelect(option.url); setOptions([]); setQuery(null); setWarnings([]); }}><div className="max-w-28 mx-auto"><BookCover url={option.url} title={option.title} shelf /></div><span className="block text-xs">{[option.source, coverLanguageLabel(option.language), option.publisher, option.year].filter(Boolean).join(' · ')}</span></button></li>)}</ul></>}
  </div>;
}
