import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => 'owner' }))
import LoansPage from '@/app/library/loans/page'
import { loanDueState } from '@/lib/books/loan-display'
import { CopyDetails } from '@/components/library/copy-details'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('private lending reminders', () => {
  it('compares calendar deadlines without timezone conversion', () => {
    expect(loanDueState(null, '2026-12-15')).toBe('No deadline'); expect(loanDueState('2026-12-14', '2026-12-15')).toBe('Overdue'); expect(loanDueState('2026-12-15', '2026-12-15')).toBe('Due today')
  })
  it('includes an optional deadline and clears it when returned', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ undo: { token: 'undo' } }) }); vi.stubGlobal('fetch', fetcher)
    const saved = vi.fn().mockResolvedValue(undefined); render(<CopyDetails book={{ id: 'copy', updatedAt: '2026-12-01T00:00:00.000Z', loanedTo: 'Friend', loanDueOn: '2026-12-15' }} onSaved={saved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit copy details' })); expect((screen.getByLabelText('Return deadline (optional)') as HTMLInputElement).value).toBe('2026-12-15')
    fireEvent.click(screen.getByRole('button', { name: 'Mark returned (save to confirm)' })); expect((screen.getByLabelText('Return deadline (optional)') as HTMLInputElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Save copy details' })); await waitFor(() => expect(saved).toHaveBeenCalledOnce()); expect(JSON.parse(fetcher.mock.calls[0][1].body).changes.loanDueOn).toBeNull()
  })
  it('shows retained history and returns through the existing versioned undo workflow', async () => {
    let returned = false
    const current = { id: 'copy', updatedAt: '2026-12-01T00:00:00.000Z', title: 'Novel', author: 'Writer', borrower: 'Friend', loanedOn: null, dueOn: '2026-12-15' }
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => { if (init?.method === 'POST') { returned = true; return { ok: true, json: async () => ({ undo: { token: 'undo' } }) } } return { ok: true, json: async () => ({ current: returned ? [] : [current], history: [{ ...current, bookId: 'copy', authorName: 'Writer', returnedAt: returned ? '2026-12-16T00:00:00.000Z' : null }] }) } }); vi.stubGlobal('fetch', fetcher)
    render(<LoansPage />); fireEvent.click(await screen.findByRole('button', { name: 'Mark returned' })); await screen.findByText('No copies are currently marked on loan.')
    const body = JSON.parse(fetcher.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string); expect(body).toMatchObject({ action: 'patch', books: [{ id: 'copy', updatedAt: current.updatedAt }], changes: { loanedTo: null } })
    fireEvent.click(screen.getByText('Recorded lending history')); expect(screen.getByText(/Returned/)).toBeDefined()
  })
})
