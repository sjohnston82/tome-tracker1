"use client";
import { SearchInput } from '@/components/ui/search-input';
import { bookSearchSuggestions } from '@/lib/books/search-suggestions';

import { useRef, useState } from "react";
import { useCacheOwner } from '@/lib/offline/owner';
import { useLibraryMemory } from '@/lib/hooks/use-library-memory';
import { filterValues, matchesLibraryFilters } from '@/lib/library/saved-filters';
import { LibraryFilters } from '@/components/library/library-filters';
import { ManualAddDialog } from '@/components/library/manual-add-dialog';
import { BookDetailsDialog } from '@/components/library/book-details-dialog';
import { BulkEditor } from '@/components/library/bulk-editor';
import { useRouter } from "next/navigation";
import { useLibrary } from "@/lib/hooks/useLibrary";
import { CoverEnrichment } from "@/components/library/cover-enrichment";
import { AlphabeticalAuthors } from "@/components/library/alphabetical-authors";
import { Button } from "@/components/ui/button";
import { OnboardingModal } from "@/components/onboarding/onboarding-modal";
import { Icon } from '@/components/ui/icon';
import { BrandedLoading } from '@/components/layout/branded-loading';
import { LibraryOverview } from '@/components/library/library-overview';
import { ActionMenu } from '@/components/ui/action-menu';

import { usePreferences } from "@/lib/preferences";

export default function LibraryPage() {
  const { preferences, ready, update, error: preferenceError } = usePreferences();
  const router = useRouter();
  const { loading, error, authors, stats, sync, isFromCache, lastSynced } = useLibrary();
  const owner = useCacheOwner();
  const memory = useLibraryMemory(owner, !loading && ready);
  const { search } = memory.value;
  const [bulk, setBulk] = useState(false);
  const [manualAdd, setManualAdd] = useState(false);
  const [openBook, setOpenBook] = useState<{ id: string; edit: boolean } | null>(null);
  const searchControls = useRef<HTMLDivElement>(null);
  const setSearch = (value: string) => memory.update({ search: value });
  const groupBySeries = memory.value.groupBySeries ?? preferences.groupBySeries;
  const books = authors.flatMap(author => author.books.map((book: any) => ({ ...book, authorName: author.name })));
  const locations = [...new Set(books.map(book => book.shelfLocation).filter(Boolean))] as string[];


  const rules = filterValues.parse(memory.value);
  const filteredAuthors = authors.map(author => ({ ...author, books: author.books.filter((book: any) => matchesLibraryFilters(book, author.name, rules)) })).filter(author => author.books.length > 0);

  if (loading && !authors.length && !manualAdd && !openBook) {
    return <BrandedLoading />;
  }
  if (error && !manualAdd && !openBook) {
    return <div className="text-center py-12 text-red-600">{error}</div>;
  }

  return (
    <>
      <OnboardingModal />
      <CoverEnrichment authors={authors} onUpdated={sync} enabled={ready && preferences.autoCovers} />
      <div className="indexed-page max-w-6xl mx-auto px-5 sm:px-8 pt-3 pb-6">
      <div className="collection-heading page-heading space-y-5">
        <div>
          <p className="page-kicker">Your personal collection</p><h1>My Library</h1>

        </div>
        <div className="library-actions-row">
          <div className="flex items-center gap-2">
          <Button onClick={() => router.push("/scan")} size="sm">
            <Icon name="scan" width="16" height="16" /> Scan
          </Button>
          <ActionMenu label="Add books" add items={[
            { label: 'Add book manually', onSelect: () => setManualAdd(true) },
            { label: 'Import collection', href: '/library/import' },
          ]} />
          </div>
          <ActionMenu label="Library actions" items={[
            { label: 'Shopping mode', href: '/shopping' },
            { label: 'Reading activity', href: '/activity' },
            { label: 'Other reading (borrowed & digital)', href: '/library/reading' },
            { label: 'Reading journal', href: '/journal' },
            { label: 'Inventory audit', href: '/library/inventory' },
            { label: 'Loans & returns', href: '/library/loans' },
            { label: 'Explore series', href: '/series' },
            { label: 'Review metadata', href: '/library/review' },
            { label: 'Edit multiple books', onSelect: () => setBulk(true) },
          ]} />
        </div>
      </div>
      {bulk && <BulkEditor key={owner} books={books} disabled={isFromCache || loading || !navigator.onLine} onChanged={sync} onClose={() => setBulk(false)} />}
      {manualAdd && <ManualAddDialog key={owner} onClose={() => setManualAdd(false)} onSaved={sync} />}
      {openBook && <BookDetailsDialog key={`${owner}:${openBook.id}`} bookId={openBook.id} initialEdit={openBook.edit} onClose={() => setOpenBook(null)} onChanged={sync} fallbackFocus={() => searchControls.current?.querySelector('input')?.focus()} />}
      <LibraryOverview authors={authors} authorCount={stats?.authorCount ?? authors.length} showCurrentlyReading={preferences.showCurrentlyReading} onChanged={sync} onOpenBook={id => setOpenBook({ id, edit: false })} />
      {isFromCache && (
        <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-200 px-4 py-2 rounded-lg text-sm mb-4">
          📴 Viewing cached data from{" "}
          {lastSynced ? new Date(lastSynced).toLocaleString() : "earlier"}
        </div>
      )}
      <div className="library-search-controls" ref={searchControls}>
      <SearchInput
        suggestions={bookSearchSuggestions(authors.flatMap(author => author.books.map((book: any) => ({ ...book, authorName: author.name }))))}
        type="search"
        aria-label="Search your library"
        placeholder="Find a book or author…"
        value={search}
        onValueChange={setSearch}
      />
      <LibraryFilters key={owner} value={memory.value} locations={locations} genres={[...new Set(books.flatMap(book => book.genres ?? []))] as string[]} tags={[...new Set(books.flatMap(book => book.tags ?? []))] as string[]} onChange={memory.update} />
      </div>
      <div className="library-toolbar flex flex-wrap items-center justify-between gap-4">
      <div role="group" aria-label="Library view" className="inline-flex p-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
        {([{ value: 'list', label: 'Author list' }, { value: 'shelves', label: 'Book shelves' }] as const).map(view => <button key={view.value} type="button" disabled={!ready} aria-pressed={preferences.libraryView === view.value} onClick={() => update({ libraryView: view.value })} className={`px-3 py-2 text-sm rounded-md font-medium focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 ${preferences.libraryView === view.value ? 'bg-blue-600 text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800'}`}>{view.label}</button>)}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={groupBySeries}
          onChange={(event) => memory.update({ groupBySeries: event.target.checked })}
        />
        Show series details
      </label>
      </div>

      {preferenceError && <p role="status" className="text-sm text-amber-700 mb-4">{preferenceError}</p>}
      {filteredAuthors.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          {authors.length ? "No matches for these filters" : "Your library is empty"}
          {!authors.length && (
            <Button onClick={() => router.push("/scan")} className="mt-4">
              Scan your first book
            </Button>
          )}
        </div>
      ) : (
        <AlphabeticalAuthors onOpenBook={id => setOpenBook({ id, edit: false })} onEditBook={id => setOpenBook({ id, edit: true })} key={`${ready}:${preferences.expandAuthors}`} expandedAuthors={memory.value.expandedAuthors} onExpandedChange={(id, expanded) => { const previous = memory.value.expandedAuthors ?? (preferences.expandAuthors ? authors.map(author => author.id) : []); memory.update({ expandedAuthors: expanded ? [...new Set([...previous, id])] : previous.filter(item => item !== id) }); }} authors={filteredAuthors} groupBySeries={groupBySeries} defaultExpanded={preferences.expandAuthors} bookSort={preferences.bookSort} view={preferences.libraryView} />
      )}
      </div>
    </>
  );
}
