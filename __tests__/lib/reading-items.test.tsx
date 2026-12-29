import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ReadingItemCapture } from '@/components/library/reading-item-capture'
import { ReadingTracker } from '@/components/library/reading-tracker'
import { readingItemInput } from '@/lib/reading/items'
import { readingHref } from '@/lib/reading/parent'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('reading without an owned copy', () => {
  it('rejects ownership flags and preserves a failed capture until confirmed', async () => {
    expect(readingItemInput.safeParse({ requestId: crypto.randomUUID(), title: 'Novel', authorName: 'Writer', format: 'PRINT', access: 'LIBRARY', owned: true }).success).toBe(false)
    let fail = true
    const fetcher = vi.fn(async () => fail ? { ok: false, json: async () => ({ message: 'Could not save.' }) } : { ok: true, json: async () => ({ item: { id: 'reading' } }) }); vi.stubGlobal('fetch', fetcher)
    const saved = vi.fn(); render(<ReadingItemCapture onClose={vi.fn()} onSaved={saved} />)
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Novel' } }); fireEvent.change(screen.getByLabelText('Author'), { target: { value: 'Writer' } }); fireEvent.click(screen.getByRole('button', { name: 'Save reading record' })); await screen.findByText('Could not save.')
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Novel'); fail = false; fireEvent.click(screen.getByRole('button', { name: 'Save reading record' })); await waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(''); const bodies = fetcher.mock.calls.map((call: any) => JSON.parse(call[1].body)); expect(bodies[0].requestId).toBe(bodies[1].requestId); expect(bodies[0]).toMatchObject({ access: 'LIBRARY', format: 'PRINT' })
  })
  it('uses minutes and the separate endpoint for audiobooks without a page-count lookup', async () => {
    const session = { id: 'session', baselinePage: 10, totalPages: 500, startedAt: null, trackedAt: '2026-12-01T00:00:00.000Z', finishedAt: null, version: 0, logs: [] }
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ session }) })); vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="audio" basePath="/api/reading/items/audio" unit="minutes" status="READING" onChanged={vi.fn()} />)
    expect(await screen.findByText('Minute 10 of 500')).toBeDefined(); expect(screen.getByRole('progressbar', { name: 'Audiobook listening progress' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Log progress' })); expect(screen.getByLabelText('Stopped at minute')).toBeDefined(); expect(fetcher.mock.calls).toHaveLength(1); expect((fetcher.mock.calls[0] as unknown[])[0]).toBe('/api/reading/items/audio/reading')
    expect(readingHref('reading-item:abc')).toBe('/library/reading/abc'); expect(readingHref('owned')).toBe('/library/book/owned')
  })
})
