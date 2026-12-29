import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EditionCorrection } from '@/components/library/edition-correction'
import { editionInput } from '@/lib/books/edition'
const book = { id: 'book', updatedAt: '2026-12-01T00:00:00.000Z', isbn13: '9780553579901', publisher: 'Old publisher', editionPages: 500 }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('edition review', () => {
  it('rejects invalid ISBNs, forged fields and unsafe addresses', () => {
    for (const changes of [{ isbn: '1234567890123' }, { coverUrl: 'javascript:alert(1)' }, { editionPages: 0 }, { title: 'overwrite' }, {}]) expect(editionInput.safeParse({ expectedUpdatedAt: book.updatedAt, changes }).success).toBe(false)
  })
  it('saves only selected fields and retains failed drafts', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Changed elsewhere' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ book: { ...book, editionPages: 608 } }) }); vi.stubGlobal('fetch', fetcher)
    const saved = vi.fn().mockResolvedValue(undefined); render(<EditionCorrection book={book} onSaved={saved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Correct edition' })); fireEvent.change(screen.getByLabelText('Proposed Publisher'), { target: { value: 'Ignored publisher' } })
    fireEvent.click(screen.getByLabelText('Change Edition page count')); fireEvent.change(screen.getByLabelText('Proposed Edition page count'), { target: { value: '608' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply selected changes' })); await screen.findByText('Changed elsewhere'); expect((screen.getByLabelText('Proposed Edition page count') as HTMLInputElement).value).toBe('608')
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ expectedUpdatedAt: book.updatedAt, changes: { editionPages: 608 } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply selected changes' })); await waitFor(() => expect(saved).toHaveBeenCalledOnce()); expect(screen.queryByLabelText('Proposed Edition page count')).toBeNull()
  })
})
