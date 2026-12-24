"use client";
import { SearchInput } from '@/components/ui/search-input';
import { bookSearchSuggestions } from '@/lib/books/search-suggestions';

import { useState } from "react";
import { useCacheOwner } from '@/lib/offline/owner';
import { useLibraryMemory } from '@/lib/hooks/use-library-memory';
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
  const setSearch = (value: string) => memory.update({ search: value });
  const groupBySeries = memory.value.groupBySeries ?? preferences.groupBySeries;
  const books = authors.flatMap(author => author.books.map((book: any) => ({ ...book, authorName: author.name })));
  const locations = [...new Set(books.map(book => book.shelfLocation).filter(Boolean))] as string[];


  const filteredAuthors = authors.map(author => ({ ...author, books: author.books.filter((book: any) =>
    (author.name.toLowerCase().includes(search.toLowerCase()) || book.title.toLowerCase().includes(search.toLowerCase())) &&
    (memory.value.status === 'all' || (book.readingStatus ?? 'UNKNOWN') === memory.value.status) &&
    (memory.value.location === 'all' || book.shelfLocation === memory.value.location) &&
    (memory.value.availability === 'all' || (memory.value.availability === 'loan' ? !!book.loanedTo : !book.loanedTo))
  ) })).filter(author => author.books.length > 0);

  if (loading && !authors.length) {
    return <BrandedLoading />;
  }
  if (error) {
    return <div className="text-center py-12 text-red-600">{error}</div>;
  }

  return (
    <>
      <OnboardingModal />
      <CoverEnrichment authors={authors} onUpdated={sync} enabled={ready && preferences.autoCovers} />
      <div className="indexed-page max-w-6xl mx-auto px-5 sm:px-8 py-6">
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
            { label: 'Add book manually', href: '/library/add' },
            { label: 'Import collection', href: '/library/import' },
          ]} />
          </div>
          <ActionMenu label="Library actions" items={[
            { label: 'Shopping mode', href: '/shopping' },
            { label: 'Reading activity', href: '/activity' },
            { label: 'Explore series', href: '/series' },
            { label: 'Review metadata', href: '/library/review' },
            { label: 'Edit multiple books', onSelect: () => setBulk(true) },
          ]} />
        </div>
      </div>
      {bulk && <BulkEditor key={owner} books={books} disabled={isFromCache || loading || !navigator.onLine} onChanged={sync} onClose={() => setBulk(false)} />}
      <LibraryOverview authors={authors} authorCount={stats?.authorCount ?? authors.length} showCurrentlyReading={preferences.showCurrentlyReading} onChanged={sync} />
      {isFromCache && (
        <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-200 px-4 py-2 rounded-lg text-sm mb-4">
          📴 Viewing cached data from{" "}
          {lastSynced ? new Date(lastSynced).toLocaleString() : "earlier"}
        </div>
      )}
      <SearchInput
        suggestions={bookSearchSuggestions(authors.flatMap(author => author.books.map((book: any) => ({ ...book, authorName: author.name }))))}
        type="search"
        aria-label="Search your library"
        placeholder="Find a book or author…"
        value={search}
        onValueChange={setSearch}
        className="mb-4"
      />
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
      <details className="library-filters mb-4"><summary>Filter books{memory.value.status !== 'all' || memory.value.location !== 'all' || memory.value.availability !== 'all' ? ' · Active' : ''}</summary><div className="grid sm:grid-cols-3 gap-3 mt-3">
        <label className="text-sm">Reading status<select className="block border rounded-lg p-2 w-full" value={memory.value.status} onChange={event => memory.update({ status: event.target.value })}><option value="all">All statuses</option><option value="READ">Read</option><option value="UNREAD">Unread</option><option value="READING">Currently reading</option><option value="UNKNOWN">Unknown</option></select></label>
        <label className="text-sm">Shelf location<select className="block border rounded-lg p-2 w-full" value={memory.value.location} onChange={event => memory.update({ location: event.target.value })}><option value="all">All locations</option>{locations.map(location => <option key={location}>{location}</option>)}</select></label>
        <label className="text-sm">Availability<select className="block border rounded-lg p-2 w-full" value={memory.value.availability} onChange={event => memory.update({ availability: event.target.value })}><option value="all">All books</option><option value="home">At home</option><option value="loan">On loan</option></select></label>
        <button type="button" className="text-sm underline text-left" onClick={() => memory.update({ search: '', status: 'all', location: 'all', availability: 'all' })}>Clear filters</button>
      </div></details>
      {preferences.libraryView === "shelves" && <details className="shelf-tips mb-5"><summary>Bookshelf tips</summary><p>Hover over a cover to enlarge it and see its title and author. Move near either edge to scroll, use the arrow buttons, or swipe. You can also focus a row and use the arrow keys.</p></details>}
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
        <AlphabeticalAuthors key={`${ready}:${preferences.expandAuthors}`} expandedAuthors={memory.value.expandedAuthors} onExpandedChange={(id, expanded) => { const previous = memory.value.expandedAuthors ?? (preferences.expandAuthors ? authors.map(author => author.id) : []); memory.update({ expandedAuthors: expanded ? [...new Set([...previous, id])] : previous.filter(item => item !== id) }); }} authors={filteredAuthors} groupBySeries={groupBySeries} defaultExpanded={preferences.expandAuthors} bookSort={preferences.bookSort} view={preferences.libraryView} />
      )}
      </div>
    </>
  );
}
