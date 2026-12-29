import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ReadingTracker } from '@/components/library/reading-tracker'
import { CurrentlyReading } from '@/components/library/currently-reading'
const session = { id: 'session', baselinePage: 224, totalPages: 480, startedAt: null, trackedAt: '2026-11-19T15:00:00Z', finishedAt: null, version: 0, logs: [] }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('reading progress interface', () => {
  it('pauses with a private reason and resumes the saved session without changing its baseline', async () => {
    let current = { ...session, stateEvents: [] as { state: 'PAUSED' | 'READING'; occurredAt: string; reason: string }[] }
    const changed = vi.fn()
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { const input = JSON.parse(String(init.body)); current = { ...current, version: current.version + 1, stateEvents: [...current.stateEvents, { state: input.state, reason: input.reason ?? '', occurredAt: new Date().toISOString() }] } }
      return { ok: true, json: async () => ({ session: current }) }
    })
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="active" status="READING" onChanged={changed} />)
    await screen.findByRole('button', { name: 'Log progress' })
    fireEvent.click(screen.getByText('Pause or stop this read'))
    fireEvent.change(screen.getByLabelText('Reason (optional, private)'), { target: { value: 'A short break' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pause reading' }))
    await screen.findByRole('button', { name: 'Resume reading' })
    expect(screen.queryByRole('button', { name: 'Log progress' })).toBeNull()
    expect(screen.getByText('Page 224 of 480')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Resume reading' }))
    await screen.findByRole('button', { name: 'Log progress' })
    expect((screen.getByLabelText('Reason (optional, private)') as HTMLInputElement).value).toBe('')
    expect(current.stateEvents.map(event => event.state)).toEqual(['PAUSED', 'READING'])
  })
  it('highlights only currently reading books and offers a zero-credit starting point', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ session: null }) }))
    render(<CurrentlyReading authors={[{ name: 'An Author', books: [{ id: 'active', title: 'Current novel', readingStatus: 'READING' }, { id: 'old', title: 'Previously read', readingStatus: 'READ' }, { id: 'next', title: 'Next novel', readingStatus: 'UNREAD' }] }]} onChanged={vi.fn()} />)
    expect(screen.getByRole('link', { name: 'Current novel' })).toBeDefined()
    expect(screen.queryByText('Previously read')).toBeNull()
    expect(screen.queryByText('Next novel')).toBeNull()
    expect(await screen.findByRole('button', { name: 'Set starting point' })).toBeDefined()
    expect(screen.getByText(/Earlier reading will not be estimated/)).toBeDefined()
  })
  it('does not backfill completion dates or offer to track legacy read books', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ session: null }) })
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="old" status="READ" onChanged={vi.fn()} />)
    await screen.findByText(/historical completion date remains unknown/)
    expect(screen.queryByRole('button', { name: 'Start reading' })).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('uses a reviewed edition count for a new read without replacing it with provider suggestions', async () => {
    const changed = vi.fn().mockResolvedValue(undefined)
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => ({ ok: true, json: async () => ({ editionPages: 608, session: options?.method === 'POST' ? { ...session, baselinePage: 0, totalPages: 608 } : null }) }))
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="unread" status="UNREAD" onChanged={changed} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Start reading' }))
    await waitFor(() => expect(changed).toHaveBeenCalledOnce())
    expect(fetcher.mock.calls.some(([url]) => url.includes('/page-count'))).toBe(false)
    expect(JSON.parse(fetcher.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string)).toMatchObject({ totalPages: 608 })
  })
  it('starts an unread book only on explicit request', async () => {
    const changed = vi.fn().mockResolvedValue(undefined)
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => ({ ok: true, json: async () => ({ session: options?.method === 'POST' ? { ...session, baselinePage: 0 } : null }) }))
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="unread" status="UNREAD" onChanged={changed} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Start reading' }))
    await waitFor(() => expect(changed).toHaveBeenCalledOnce())
    expect(JSON.parse(fetcher.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string)).toEqual({ action: 'start', page: 0, totalPages: null })
  })
  it('logs a stopping page, timestamp and note without crediting the baseline', async () => {
    const changed = vi.fn().mockResolvedValue(undefined)
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
      const body = options?.body ? JSON.parse(options.body as string) : null
      return { ok: true, json: async () => ({ session: body ? { ...session, version: 1, logs: [{ id: 'entry', page: body.page, occurredAt: body.occurredAt, createdAt: body.occurredAt, note: body.note, isCompletion: false }] } : session }) }
    })
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="active" status="READING" onChanged={changed} />)
    await screen.findByText('0 pages logged since your starting point')
    fireEvent.click(screen.getByRole('button', { name: 'Log progress' }))
    fireEvent.change(screen.getByLabelText('Stopped on page'), { target: { value: '230' } })
    fireEvent.change(screen.getByLabelText('Reading note (optional)'), { target: { value: 'Chapter five' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save progress' }))
    await screen.findByText('6 pages logged since your starting point')
    fireEvent.click(screen.getByRole('button', { name: 'Log progress' }))
    expect((screen.getByLabelText('Reading note (optional)') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Stopped on page') as HTMLInputElement).value).toBe('230')
    expect(JSON.parse(fetcher.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string)).toMatchObject({ action: 'log', page: 230, note: 'Chapter five', finish: false, requestId: expect.any(String), occurredAt: expect.stringMatching(/Z$/) })
  })
  it('converts percentage entries to the nearest page without changing the baseline', async () => {
    const changed = vi.fn();
    const fetcher = vi.fn(async (_url: string, _options?: RequestInit) => ({ ok: true, json: async () => ({ session }) }));
    vi.stubGlobal('fetch', fetcher);
    render(<ReadingTracker bookId="active" status="READING" onChanged={changed} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log progress' }));
    fireEvent.change(screen.getByLabelText('Progress entry unit'), { target: { value: 'percent' } });
    fireEvent.change(screen.getByLabelText('Percent read'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save progress' }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(JSON.parse(fetcher.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as string)).toMatchObject({ page: 240, action: 'log' });
  });

  it('shows saved progress and offers page settings when the total is missing', async () => {
    const changed = vi.fn().mockResolvedValue(undefined)
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => ({ ok: true, json: async () => url.includes('page-count') ? { suggested: 608, options: [{ pages: 608, title: 'My edition', source: 'Open Library' }], message: 'Edition found' } : { session: { ...session, totalPages: init?.method === 'POST' ? 608 : null } } }))
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="active" status="READING" onChanged={changed} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Set page count' }))
    expect(screen.getByText(/Add your edition/)).toBeDefined()
    expect(screen.queryByRole('progressbar')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Use 608 pages' }))
    expect((screen.getByLabelText('Total pages (optional)') as HTMLInputElement).value).toBe('608')
    expect(screen.getByText('Page settings').closest('details')?.open).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save page settings' }))
    const bar = await screen.findByRole('progressbar', { name: 'Book page progress' })
    expect(bar.getAttribute('value')).toBe('224')
    expect(bar.getAttribute('max')).toBe('608')
    await waitFor(() => expect(changed).toHaveBeenCalledOnce())
  })
  it('preserves a failed progress draft and clears it only after a successful retry', async () => {
    let rejectSave = true
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({ ok: !init?.method || !rejectSave, json: async () => init?.method && rejectSave ? { message: 'Please retry.' } : { session } }))
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingTracker bookId="active" status="READING" onChanged={vi.fn().mockRejectedValue(new Error('Refresh failed'))} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Log progress' }))
    fireEvent.change(screen.getByLabelText('Stopped on page'), { target: { value: '250' } })
    fireEvent.change(screen.getByLabelText('Reading note (optional)'), { target: { value: 'Keep this draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save progress' }))
    await screen.findByText('Please retry.')
    expect((screen.getByLabelText('Stopped on page') as HTMLInputElement).value).toBe('250')
    expect((screen.getByLabelText('Reading note (optional)') as HTMLInputElement).value).toBe('Keep this draft')
    rejectSave = false
    fireEvent.click(screen.getByRole('button', { name: 'Save progress' }))
    await screen.findByText(/Reading log saved. The library could not refresh/)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Log progress' }))
    expect((screen.getByLabelText('Reading note (optional)') as HTMLInputElement).value).toBe('')
    const writes = fetcher.mock.calls.filter(([, init]) => init?.method)
    expect(JSON.parse(String(writes[0][1]?.body)).requestId).toBe(JSON.parse(String(writes[1][1]?.body)).requestId)
  })

})
