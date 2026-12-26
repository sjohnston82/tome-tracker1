'use client'
import { useMemo } from 'react'
import { LetterShelf } from './letter-shelf'
import { AuthorCard } from './author-card'
import { AlphabeticalSections } from './alphabetical-sections'
import { groupAuthors } from '@/lib/books/author-groups'
type Author = { id: string; name: string; books: { id: string; title: string; coverUrl?: string | null; seriesName?: string | null; publicationYear?: number | null; seriesNumber?: number | null }[] }
export function AlphabeticalAuthors({ authors, groupBySeries, defaultExpanded = false, bookSort = 'series', view = 'list', expandedAuthors, onExpandedChange, onEditBook }: { onEditBook?: (id: string) => void; expandedAuthors?: string[] | null; onExpandedChange?: (id: string, expanded: boolean) => void; authors: Author[]; groupBySeries: boolean; view?: 'list' | 'shelves'; defaultExpanded?: boolean; bookSort?: 'title' | 'series' | 'year' }) {
  const groups = useMemo(() => groupAuthors(authors), [authors])
  return <AlphabeticalSections groups={groups}>{(group, letter) => view === 'shelves'
    ? <LetterShelf letter={letter} authors={group} groupBySeries={groupBySeries} bookSort={bookSort} onEditBook={onEditBook} />
    : <div className="space-y-3">{group.map(author => <AuthorCard key={author.id} expanded={expandedAuthors == null ? undefined : expandedAuthors.includes(author.id)} onExpandedChange={value => onExpandedChange?.(author.id, value)} author={author} groupBySeries={groupBySeries} defaultExpanded={defaultExpanded} bookSort={bookSort} onEditBook={onEditBook} />)}</div>}
  </AlphabeticalSections>
}
