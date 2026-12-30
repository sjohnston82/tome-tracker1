import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
const account = vi.hoisted(() => ({ owner: 'owner' as string | null }))
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => account.owner }))
import { AudibleImport } from '@/components/import/audible-import'
const row = { row: 2, title: 'Listening novel', authorName: 'A Writer', asin: 'B000TEST01', narrators: 'A Narrator', duration: '10h', progress: 'Finished', coverUrl: '', readingStatus: 'READ', sourceFormat: 'Unabridged Audiobook', language: 'English', fromPlusCatalog: 'false', skip: false, match: null, workId: null, separate: false }
const draft = { fileName: 'audio.csv', hash: 'a'.repeat(64), rows: [row], importPosition: true }
const report = { token: '11111111-1111-4111-8111-111111111111', applied: false, ready: true, summary: { add: 1, reuse: 0, duplicate: 0, skip: 0, review: 0, positions: 0 }, rows: [{ row: 2, title: row.title, action: 'add', itemId: null, candidates: [], works: [], messages: [] }] }
const response = (data: unknown, ok = true) => ({ ok, json: async () => data })
function setup(fail = false) { const fetcher = vi.fn(async (_url: string, init: RequestInit) => init.body instanceof FormData ? response({ draft }) : JSON.parse(init.body as string).mode === 'preview' ? response(report) : fail ? response({ message: 'Your reading list changed. Preview again.' }, false) : response({ ...report, applied: true })); vi.stubGlobal('fetch', fetcher); return fetcher }
async function upload() { fireEvent.change(screen.getByLabelText(/Audible Raw data CSV/), { target: { files: [new File(['csv'], 'audio.csv')] } }); await screen.findByText('1 rows in audio.csv') }
beforeEach(() => { account.owner = 'owner'; vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
describe('Audible import screen', () => {
  it('uploads without writes, confirms a reviewed token, and clears successful captures', async () => {
    const fetcher = setup(); render(<AudibleImport />); await upload(); expect(fetcher).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Preview Audible import' })); await screen.findByText('Audiobook preview')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Audible import' })); await screen.findByText('Audible import complete')
    expect(JSON.parse(fetcher.mock.calls[2][1].body as string)).toEqual({ mode: 'apply', token: report.token }); expect(screen.queryByText('1 rows in audio.csv')).toBeNull(); expect(screen.getByRole('link', { name: 'View Other reading' }).getAttribute('href')).toBe('/library/reading')
  })
  it('invalidates edited previews and keeps failed source corrections for another attempt', async () => {
    setup(true); render(<AudibleImport />); await upload(); fireEvent.click(screen.getByRole('button', { name: 'Preview Audible import' })); await screen.findByText('Audiobook preview')
    fireEvent.click(screen.getByText(/^Row 2:/)); fireEvent.change(screen.getByLabelText('Duration row 2'), { target: { value: '12h 30m' } }); expect(screen.getByRole('button', { name: 'Confirm Audible import' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Audible preview' })); await screen.findByText('Audiobook preview'); fireEvent.click(screen.getByRole('button', { name: 'Confirm Audible import' })); await screen.findByText('Your reading list changed. Preview again.'); expect((screen.getByLabelText('Duration row 2') as HTMLInputElement).value).toBe('12h 30m')
  })
  it('clears private state on account changes and ignores delayed responses from the old account', async () => {
    let finish!: (value: unknown) => void; vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve })))
    const view = render(<AudibleImport />); fireEvent.change(screen.getByLabelText(/Audible Raw data CSV/), { target: { files: [new File(['csv'], 'audio.csv')] } }); account.owner = 'other'; view.rerender(<AudibleImport />); await act(async () => finish(response({ draft }))); expect(screen.queryByText('1 rows in audio.csv')).toBeNull()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); fireEvent(window, new Event('offline')); expect(screen.getByLabelText(/Audible Raw data CSV/).hasAttribute('disabled')).toBe(true)
  })
})
