import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ReadingJournal } from '@/components/library/reading-journal'
import { journalInput, journalMarkdown } from '@/lib/reading/journal'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('reading journal', () => {
  it('retains a failed draft/request identity, clears capture fields on success and supports removal undo', async () => {
    let fail = true, note: Record<string, unknown> | null = null
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) return { ok: true, json: async () => ({ entries: note && !note.deletedAt ? [note] : [], nextCursor: null, context: { title: 'Novel', sessions: [] } }) }
      const body = JSON.parse(String(init.body))
      if (body.action === 'create' && fail) return { ok: false, json: async () => ({ message: 'Retry your note.' }) }
      note = body.action === 'create' ? { ...body, id: 'note', title: 'Novel', authorName: 'Writer', version: 0, createdAt: '2026-12-29T12:00:00Z', deletedAt: null, isbn13: null } : { ...note, version: 1, deletedAt: body.action === 'remove' ? '2026-12-29T12:01:00Z' : null }
      return { ok: true, json: async () => ({ entry: note }) }
    })
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingJournal bookId="book" />)
    await screen.findByText('No journal notes match this view.')
    fireEvent.change(screen.getByLabelText('Note type'), { target: { value: 'QUOTE' } })
    fireEvent.change(screen.getByLabelText('Journal note'), { target: { value: 'A passage to remember' } })
    fireEvent.change(screen.getByLabelText('Page reference (optional)'), { target: { value: '224' } })
    fireEvent.change(screen.getByLabelText('Chapter reference (optional)'), { target: { value: 'Twelve' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save journal note' }))
    await screen.findByRole('alert')
    expect((screen.getByLabelText('Journal note') as HTMLTextAreaElement).value).toBe('A passage to remember')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Save journal note' }))
    await screen.findByText('Journal saved.')
    expect((screen.getByLabelText('Journal note') as HTMLTextAreaElement).value).toBe('')
    expect((screen.getByLabelText('Page reference (optional)') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Chapter reference (optional)') as HTMLInputElement).value).toBe('')
    const writes = fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(JSON.parse(String(writes[0][1]?.body)).requestId).toBe(JSON.parse(String(writes[1][1]?.body)).requestId)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove note' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo note removal' }))
    await screen.findByText('A passage to remember')
  })
  it('validates anchors and exports literal private Markdown without raw HTML or removed notes', () => {
    expect(journalInput.safeParse({ action: 'create', bookId: crypto.randomUUID(), sessionId: null, requestId: crypto.randomUUID(), kind: 'QUOTE', text: 'Note', page: -1, chapter: null }).success).toBe(false)
    const note = { title: '<script>title</script>', authorName: 'Writer', kind: 'QUOTE' as const, text: '<img src=x onerror=evil>\n# Not a heading', page: 224, chapter: null, createdAt: '2026-12-29T12:00:00Z', deletedAt: null }
    const output = journalMarkdown([note, { ...note, text: 'Removed secret', deletedAt: note.createdAt }])
    expect(output).toContain('Page 224')
    expect(output).toContain('&lt;img')
    expect(output).not.toContain('<img')
    expect(output).not.toContain('Removed secret')
  })
})
