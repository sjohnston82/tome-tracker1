"use client";
import { SearchInput } from '@/components/ui/search-input';
import { bookSearchSuggestions } from '@/lib/books/search-suggestions';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { MetadataReviewDialog, type ReviewExtra } from '@/components/books/metadata-review-dialog';
import { useCacheOwner } from '@/lib/offline/owner';
import { useOfflineLibrary } from '@/lib/hooks/useOfflineLibrary';
import { inReviewSection, reviewPresentation, type ReviewSection } from '@/lib/review/presentation';
import type { ReviewAction, ReviewItem, ReviewQueue } from '@/lib/review/types';

const sections: { id: ReviewSection; label: string; description: string }[] = [
  { id: 'attention', label: 'Questions to check', description: 'Your saved details and an import disagree, or a row needs matching. Check these when you have time; nothing changes automatically.' },
  { id: 'series', label: 'Series order', description: 'These positions have not been verified. Unchecked does not mean incorrect, and you can leave them for later.' },
  { id: 'missing', label: 'Missing details', description: 'Optional improvements such as covers, ISBNs and publication years. Your library works without them; unknown is fine.' },
  { id: 'reviewed', label: 'Reviewed', description: 'Questions where you chose to keep your saved details. Reopen one to reconsider. Corrected items disappear when the values agree.' },
];

export default function MetadataReviewPage() {
  const owner = useCacheOwner(), { isOnline } = useOfflineLibrary();
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const mutation = useRef(false), epoch = useRef(0);
  const [data, setData] = useState<{ owner: string; queue: ReviewQueue } | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0), [section, setSection] = useState<ReviewSection>('attention'), [search, setSearch] = useState(''), [limit, setLimit] = useState(20);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { epoch.current++; mutation.current = false; setBusy(false); setSelected(null); setSearch(''); setSection('attention'); setLimit(20); }, [owner]);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError(''); setNotice(''); setSelected(null);
    if (!owner || !isOnline) { setLoading(false); return; }
    setLoading(true);
    void (async () => {
      try {
        const response = await fetch('/api/metadata-review', { cache: 'no-store', signal: controller.signal });
        const result = await response.json(); if (!response.ok) throw new Error(result.message || 'The review list could not be loaded.');
        if (!controller.signal.aborted && ownerRef.current === owner) setData({ owner, queue: result });
      } catch (cause) { if (!controller.signal.aborted && ownerRef.current === owner) setError(cause instanceof Error ? cause.message : 'The review list could not be loaded.'); }
      finally { if (!controller.signal.aborted && ownerRef.current === owner) setLoading(false); }
    })();
    return () => controller.abort();
  }, [owner, isOnline, attempt]);
  const act = async (item: ReviewItem, action: ReviewAction, extra?: ReviewExtra): Promise<boolean> => {
    if (mutation.current || !owner || !isOnline) return false;
    const account = owner, generation = epoch.current; mutation.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/metadata-review', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, version: item.version, action, ...extra }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.message || 'The review change could not be saved.');
      if (ownerRef.current !== account || generation !== epoch.current) return false;
      const refreshed = await fetch('/api/metadata-review', { cache: 'no-store' }); const queue = await refreshed.json();
      if (!refreshed.ok) throw new Error('The change was saved, but the list could not be refreshed. Refresh before continuing.');
      if (ownerRef.current !== account || generation !== epoch.current) return false;
      setData({ owner: account, queue }); setSelected(null);
      setNotice(action === 'keep' ? 'Saved details kept. This question is now in Reviewed; no book details changed.' : action === 'reopen' ? 'Question reopened. Your saved details have not changed.' : action === 'pin' ? 'Existing record linked. Its details were preserved. Preview your collection again before importing.' : action === 'confirm' ? 'Series order marked as checked. No books were added or reordered.' : `Correction saved for ${item.title}. Other book details were preserved.`);
      return true;
    } catch (cause) { if (ownerRef.current === account && generation === epoch.current) setError(cause instanceof Error ? cause.message : 'The review change could not be saved.'); return false; }
    finally { if (generation === epoch.current) { mutation.current = false; if (ownerRef.current === account) setBusy(false); } }
  };
  const queue = data?.owner === owner ? data.queue : null;
  const selectedItem = queue?.items.find(item => item.id === selected);
  const sectionItems = (queue?.items ?? []).filter(item => inReviewSection(item, section));
  const filtered = sectionItems.filter(item => `${item.title} ${item.author} ${reviewPresentation(item).title} ${item.message} ${item.source ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  const questions = queue?.items.filter(item => inReviewSection(item, 'attention')).length ?? 0;
  return <div className="max-w-4xl mx-auto px-5 sm:px-8 pt-3 pb-6 space-y-6">
    <header className="page-heading"><p className="page-kicker">A little care for your collection</p><h1 className="text-3xl font-bold mt-2">Metadata review</h1><p className="page-subtitle">Make your book details clearer, one question at a time. You decide what to keep.</p></header>
    <Link href="/library" className="inline-block text-sm underline">← Back to library</Link>
    {!owner ? <p>Sign in to review your catalog.</p> : !isOnline ? <p role="status">Reconnect to review or change metadata. Your downloaded library is still available offline.</p> : <>
      {loading && <p role="status">Loading review items…</p>}
      {error && !selectedItem && <div className="space-y-3"><p role="alert" className="text-red-600">{error}</p><Button variant="secondary" disabled={busy} onClick={() => setAttempt(value => value + 1)}>Refresh review list</Button></div>}
      {notice && <p role="status" className="review-callout">{notice}</p>}
      {queue && <>
        <section className="review-intro" aria-label="Review overview"><h2 className="text-xl font-semibold">{questions ? `${questions} ${questions === 1 ? 'question' : 'questions'} to check` : 'No conflicting details to check'}</h2><p className="mt-2 text-sm">Your books stay as they are until you approve a change. Series checks and missing details are listed separately, so optional tidying does not look like a broken library.</p><details className="review-extra mt-4"><summary>What does a review mean?</summary><p className="mt-3 text-sm">An import is another source of information, not a correction by default. A different year can describe a different edition; an old spreadsheet may have an outdated reading status. Keeping your saved details simply clears the question. Nothing here deletes books or invents reading dates.</p></details></section>
        {queue.pendingImport && <p className="review-callout text-sm">You have a saved import preview. Matching a row here does not add books. <Link href="/series?import=1" className="underline">Return to collection import</Link> to preview your file again and confirm the import.</p>}
        <nav className="review-sections" aria-label="Review sections">{sections.map(tab => <button key={tab.id} type="button" aria-pressed={section === tab.id} onClick={() => { setSection(tab.id); setSearch(''); setLimit(20); }}><span>{tab.label}</span><span className="review-section-count">{queue.items.filter(item => inReviewSection(item, tab.id)).length}</span></button>)}</nav>
        <p className="text-sm text-gray-500">{sections.find(tab => tab.id === section)!.description}</p>
        {!!sectionItems.length && <SearchInput label="Search review items" value={search} onValueChange={value => { setSearch(value); setLimit(20); }} suggestions={bookSearchSuggestions(sectionItems.map(item => ({ title: item.title, authorName: item.author })))} />}
        <ul className="review-list" aria-label="Review items">{filtered.slice(0, limit).map(item => {
          const copy = reviewPresentation(item);
          return <li key={item.id}><button type="button" className="review-row" disabled={busy || !!error} onClick={() => setSelected(item.id)}><span className="min-w-0"><span className="review-row-title">{item.title}</span>{item.author && <span className="review-row-author">{item.author}</span>}<span className="review-row-question">{copy.title}</span><span className="review-row-context">{item.ownership}{item.blocking ? ' · Needed before import' : ''}</span></span><span className="review-row-open">Review <span aria-hidden="true">→</span></span></button></li>;
        })}</ul>
        {!filtered.length && <p className="review-empty">{search ? 'No books match your search in this section.' : section === 'attention' ? 'Nothing needs a decision here. You can browse the optional details, or get back to your books.' : section === 'reviewed' ? 'No questions have been kept yet. Your decisions will appear here.' : 'Nothing to check in this section.'}</p>}
        {filtered.length > limit && <Button variant="secondary" onClick={() => setLimit(value => value + 20)}>Show more ({filtered.length - limit} remaining)</Button>}
        {!!queue.importNotes?.length && <details className="review-extra border-t pt-5"><summary>Earlier import notes ({queue.importNotes.length})</summary><p className="mt-3">These describe differences between the files when they were compared. They are reference notes, not current ownership problems. Books you add later do not need to appear in the original spreadsheet.</p><ul className="mt-4 space-y-4">{queue.importNotes.map(note => <li key={note.id}><p className="font-semibold">{note.title}</p><p className="mt-1">{note.message}</p>{note.source && <p className="text-xs mt-1">Source: {note.source}</p>}</li>)}</ul></details>}
        {selectedItem && <MetadataReviewDialog key={`${selectedItem.id}:${selectedItem.version}`} item={selectedItem} busy={busy} error={error} onClose={() => setSelected(null)} onAction={act} />}
      </>}
    </>}
  </div>;
}
