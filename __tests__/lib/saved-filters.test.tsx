import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => 'owner' }))
import { SavedFilters } from '@/components/library/saved-filters'
import { filterValues, matchesLibraryFilters, savedFiltersState } from '@/lib/library/saved-filters'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('saved library filters', () => {
  it('applies live rules to new books rather than storing fixed book IDs', () => {
    const filters = filterValues.parse({ status: 'UNREAD', genre: 'Fantasy', availability: 'home', tag: 'Favorite' })
    const book = { title: 'A new arrival', readingStatus: 'UNREAD', genres: ['fantasy'], tags: ['favorite'], loanedTo: null }
    expect(matchesLibraryFilters(book, 'Writer', filters)).toBe(true)
    expect(matchesLibraryFilters({ ...book, loanedTo: 'Someone' }, 'Writer', filters)).toBe(false)
    expect(matchesLibraryFilters({ ...book, readingStatus: 'READ' }, 'Writer', filters)).toBe(false)
    expect(matchesLibraryFilters(book, 'Writer', { ...filters, search: 'writer' })).toBe(true)
    expect(savedFiltersState.safeParse({ revision: crypto.randomUUID(), views: Array.from({ length: 21 }, (_, index) => ({ id: crypto.randomUUID(), name: `View ${index}`, filters })) }).success).toBe(false)
  })
  it('preserves a failed view name, clears it only after saving and applies saved rules', async () => {
    const rules = filterValues.parse({ search: 'Dune', status: 'UNREAD', availability: 'home' })
    let fail = true
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) return { ok: true, json: async () => ({ revision: null, views: [] }) }
      const input = JSON.parse(String(init.body))
      return fail ? { ok: false, json: async () => ({ message: 'Retry your view.' }) } : { ok: true, json: async () => ({ revision: 'saved', views: [{ id: 'view', name: input.name, filters: input.filters }] }) }
    })
    vi.stubGlobal('fetch', fetcher)
    const apply = vi.fn()
    render(<SavedFilters value={rules} onApply={apply} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Save current filters as a view' }))
    fireEvent.change(screen.getByLabelText('View name'), { target: { value: 'Next reads' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save view' }))
    await screen.findByRole('alert')
    expect((screen.getByLabelText('View name') as HTMLInputElement).value).toBe('Next reads')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Save view' }))
    await waitFor(() => expect(screen.queryByLabelText('View name')).toBeNull())
    fireEvent.change(screen.getByLabelText('Saved view'), { target: { value: 'view' } })
    expect(apply).toHaveBeenCalledWith(rules)
    expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body)).filters.search).toBe('Dune')
  })
})
