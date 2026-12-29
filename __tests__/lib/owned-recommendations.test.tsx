import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => 'owner' }))
vi.mock('@/components/library/book-details-dialog', () => ({ BookDetailsDialog: ({ bookId }: { bookId: string }) => <div role="dialog">{bookId}</div> }))
import { OwnedRecommendations } from '@/components/library/owned-recommendations'
import { ownedFilters, selectOwnedPicks, type OwnedCandidate, remapOwnedFeedback } from '@/lib/recommendations/owned'
import type { ChecklistSeries } from '@/lib/series/checklist'
const candidate = (id: string, extra: Partial<OwnedCandidate> = {}): OwnedCandidate => ({ id, title: `Book ${id}`, authorName: `Writer ${id}`, readingStatus: 'UNREAD', coverUrl: null, loanedTo: null, genres: ['Fantasy'], totalPages: null, workId: null, openLibraryId: null, ...extra })
const filters = ownedFilters.parse({})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('owned recommendation decisions', () => {
  it('uses ownership/read/availability filters and never treats unknown length as zero', () => {
    const books = [candidate('short', { totalPages: 100 }), candidate('long', { totalPages: 500 }), candidate('unknown'), candidate('loan', { loanedTo: 'Private borrower' }), ...['READ', 'READING', 'PAUSED', 'DNF', 'UNKNOWN'].map(status => candidate(status, { readingStatus: status }))]
    const choose = (options = filters) => selectOwnedPicks(books, [], [], null, options, [])
    expect(choose().map(book => book.id).sort()).toEqual(['long', 'short', 'unknown'])
    expect(choose({ ...filters, maxPages: 200, includeUnknownLength: false }).map(book => book.id)).toEqual(['short'])
    expect(choose({ ...filters, maxPages: 200 }).find(book => book.id === 'unknown')?.reasons.join(' ')).toContain('included because you allowed unknown lengths')
    expect(choose({ ...filters, includeLoaned: true }).some(book => book.id === 'loan')).toBe(true)
  })
  it('uses recent personal ratings once per work and respects temporary/permanent dismissals', () => {
    const now = new Date('2026-12-29T12:00:00Z'), books = [candidate('a'), candidate('b'), candidate('c')]
    const signals = [{ workId: 'w', rating: 5, authorName: 'Writer b', genres: ['Fantasy'], updatedAt: '2026-12-20' }]
    expect(selectOwnedPicks(books, [], signals, null, filters, [], now)[0].id).toBe('b')
    const feedback = { revision: crypto.randomUUID(), items: [{ bookId: 'b', kind: 'not-now' as const, at: '2026-12-28T12:00:00Z' }, { bookId: 'c', kind: 'not-for-me' as const, at: '2026-01-01T12:00:00Z' }] }
    expect(selectOwnedPicks(books, [], signals, feedback, filters, [], now).map(book => book.id)).toEqual(['a'])
    expect(selectOwnedPicks(books, [], signals, feedback, filters, [], new Date('2027-01-05')).some(book => book.id === 'b')).toBe(true)
    expect(selectOwnedPicks(books, [], [...signals, { ...signals[0], rating: 1, updatedAt: '2026-12-25' }], null, filters, [], now).find(book => book.id === 'b')?.reasons.join(' ')).not.toContain('rated another work')
  })
  it('uses confirmed main-entry progress, never treating a collection gap as a completed read', () => {
    const series: ChecklistSeries = { id: 's', name: 'Story', description: null, entries: [1, 2].map(position => ({ id: `e${position}`, position, entryType: 'MAIN', isConfirmed: true, work: { id: `w${position}`, title: `Book ${position}`, authorName: 'Writer', publicationYear: null, editions: [{ id: String(position), title: `Book ${position}`, readingStatus: position === 1 ? 'READ' : 'UNREAD', isbn13: null }], containedIn: [] } })) }
    expect(selectOwnedPicks([candidate('2')], [series], [], null, filters, [])[0].reasons.join(' ')).toContain('earlier main entries are marked read')
    series.entries[0].work.editions = []
    expect(selectOwnedPicks([candidate('2')], [series], [], null, filters, [])[0].reasons.join(' ')).not.toContain('earlier main entries')
    series.entries[0].isConfirmed = false
    expect(selectOwnedPicks([candidate('2')], [series], [], null, filters, [])[0].score).toBe(1)
  })
  it('remaps dismissed book identities and omits deleted copies', () => {
    const id = crypto.randomUUID(), other = crypto.randomUUID(), revision = crypto.randomUUID()
    expect(remapOwnedFeedback({ revision, items: [{ bookId: id, kind: 'not-for-me', at: '2026-01-01T00:00:00Z' }, { bookId: other, kind: 'not-now', at: '2026-01-01T00:00:00Z' }] }, new Map([[id, 'restored']])).items.map(item => item.bookId)).toEqual(['restored'])
  })
})
describe('owned recommendation interface', () => {
  it('queues and dismisses without wishlist writes, and opens the normal book dialog', async () => {
    const book = { ...candidate('book'), reasons: ['Owned and unread.'], score: 1, summary: 'A saved metadata summary.' }
    let hidden = false
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        if (url.includes('up-next')) return { ok: true, json: async () => ({ revision: 'queue', bookIds: ['book'], books: [] }) }
        hidden = body.action !== 'reset'; return { ok: true, json: async () => ({ revision: 'feedback' }) }
      }
      return { ok: true, json: async () => ({ userId: 'owner', suggestions: hidden ? [] : [book], genres: ['Fantasy'], queue: { revision: null, bookIds: [], books: [] }, feedbackRevision: null, hiddenCount: hidden ? 1 : 0 }) }
    })
    vi.stubGlobal('fetch', fetcher)
    render(<OwnedRecommendations />)
    await screen.findByText('A saved metadata summary.')
    fireEvent.click(screen.getByRole('button', { name: 'Add to Up Next' }))
    await screen.findByRole('button', { name: 'In Up Next' })
    fireEvent.click(screen.getByRole('button', { name: 'Open book' }))
    expect(screen.getByRole('dialog').textContent).toBe('book')
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    await screen.findByRole('button', { name: 'Restore dismissed suggestions' })
    fireEvent.click(screen.getByRole('button', { name: 'Restore dismissed suggestions' }))
    await waitFor(() => expect(screen.getByText('A saved metadata summary.')).toBeDefined())
    expect(fetcher.mock.calls.some(([url]) => url.includes('wishlist'))).toBe(false)
  })
})
