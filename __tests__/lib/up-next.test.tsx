import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => 'owner' }))
import { UpNext } from '@/components/library/up-next'
import { upNextInput, remapUpNext } from '@/lib/reading/up-next'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('Up Next interface', () => {
  it('adds an owned unread book, clears selection and removes from the queue without deleting the book', async () => {
    let queue = { revision: null as string | null, bookIds: [] as string[], books: [] as { id: string; title: string; author: { name: string }; coverUrl: null; readingStatus: string; loanedTo: null }[] }
    const book = { id: 'book', title: 'Next novel', author: { name: 'Writer' }, coverUrl: null, readingStatus: 'UNREAD', loanedTo: null }
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { const body = JSON.parse(String(init.body)); queue = { revision: 'saved', bookIds: body.bookIds, books: body.bookIds.length ? [book] : [] } }
      return { ok: true, json: async () => queue }
    })
    vi.stubGlobal('fetch', fetcher)
    render(<UpNext authors={[{ name: 'Writer', books: [book, { id: 'read', title: 'Old novel', readingStatus: 'READ' }, { id: 'loan', title: 'Lent novel', readingStatus: 'UNREAD', loanedTo: 'Someone' }] }]} />)
    await screen.findByText('No books queued yet. Choose up to five unread books.')
    expect(screen.queryByRole('option', { name: /Old novel|Lent novel/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('Unread book at home'), { target: { value: 'book' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to Up Next' }))
    await screen.findByRole('link', { name: 'Next novel' })
    expect((screen.getByLabelText('Unread book at home') as HTMLSelectElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Next novel from Up Next' }))
    await waitFor(() => expect(queue.bookIds).toEqual([]))
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(0)
  })
  it('bounds and remaps backup queue identities', () => {
    const a = crypto.randomUUID(), b = crypto.randomUUID(), revision = crypto.randomUUID()
    expect(upNextInput.safeParse({ revision, bookIds: [a, a] }).success).toBe(false)
    expect(remapUpNext({ revision, bookIds: [a, b] }, new Map([[a, 'new-id']]))).toEqual({ revision, bookIds: ['new-id'] })
  })
})
