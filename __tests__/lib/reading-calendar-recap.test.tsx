import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { buildReadingActivity } from '@/lib/reading/activity'
import { calendarCells, recapSVG } from '@/lib/reading/recap'
import { ReadingCalendar } from '@/components/library/reading-calendar'
import { ShareRecap } from '@/components/library/share-recap'
const activity = () => buildReadingActivity([{ id: 's', baselinePage: 100, finishedAt: '2026-01-02T00:30:00Z', book: { id: 'book', title: '<img src=x> A private title', author: { name: 'Writer & Friend' } }, logs: [{ id: 'l', page: 125, occurredAt: '2026-01-02T00:30:00Z', createdAt: '2026-01-02T00:30:00Z', note: 'Private journal text' } as { id: string; page: number; occurredAt: string; createdAt: string }] }], 2026, 'America/New_York', 150, new Date('2026-02-01T12:00:00Z'))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('reading calendar and recap privacy', () => {
  it('keeps daily page credit consistent with monthly/yearly totals in the selected timezone', () => {
    const data = activity()
    expect(data.days?.[0]).toMatchObject({ day: '2026-01-01', pages: 25, entries: 1, finished: [{ bookId: 'book' }] })
    expect(data.days?.reduce((n, day) => n + day.pages, 0)).toBe(data.totals.pages)
    expect(JSON.stringify(data.days)).not.toContain('Private journal text')
    expect(calendarCells(2024, 2).filter(Boolean)).toHaveLength(29)
    expect(calendarCells(2025, 2).filter(Boolean)).toHaveLength(28)
  })
  it('opens calendar dates without inventing activity in gaps', async () => {
    render(<ReadingCalendar activity={activity()} />)
    fireEvent.click(screen.getByText('Reading calendar'))
    const details = screen.getByText('Reading calendar').closest('details')!; details.open = true; fireEvent(details, new Event('toggle'))
    fireEvent.change(await screen.findByLabelText('Calendar month'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: '2026-01-01: 25 pages logged, 1 completed reads' }))
    expect(screen.getByRole('region', { name: 'Reading on 2026-01-01' }).textContent).toContain('25 newly logged pages')
    fireEvent.click(screen.getByRole('button', { name: '2026-01-03: 0 pages logged, 0 completed reads' }))
    expect(screen.getByText('No recorded activity for this date.')).toBeDefined()
  })
  it('excludes titles by default, escapes opted-in text and never serializes notes/account data', () => {
    const quarter = { ...activity().quarters[0], personalNotes: 'Do not share my notes', loanedTo: 'Private borrower', email: 'private@example.test' }
    const totalsOnly = recapSVG(2026, quarter)
    expect(totalsOnly).not.toContain('private title')
    const withTitles = recapSVG(2026, quarter, true)
    expect(withTitles).toContain('&lt;img src=x&gt; A private title')
    expect(withTitles).toContain('Writer &amp; Friend')
    for (const output of [totalsOnly, withTitles]) { expect(output).not.toContain('<img'); expect(output).not.toContain('Private borrower'); expect(output).not.toContain('private@example.test'); expect(output).not.toContain('Do not share my notes'); expect(output).toContain('completed reads') }
  })
  it('previews before exporting and revokes temporary files on close', async () => {
    const create = vi.fn().mockReturnValue('blob:recap'), revoke = vi.fn()
    vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = revoke })
    render(<ShareRecap year={2026} quarter={activity().quarters[0]} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Preview or download recap' }))
    await screen.findByRole('dialog')
    expect(screen.getByRole('checkbox').getAttribute('checked')).toBeNull()
    expect(await screen.findByRole('link', { name: 'Download SVG' })).toBeDefined()
    fireEvent.click(screen.getByRole('checkbox'))
    await waitFor(() => expect(screen.getByRole('img').getAttribute('alt')).toContain('with selected book titles'))
    fireEvent.click(screen.getByRole('button', { name: 'Close your reading recap' }))
    await waitFor(() => expect(revoke).toHaveBeenCalled())
  })
  it('prepares a PNG before invoking the native share action', async () => {
    vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn().mockReturnValue('blob:prepared'); static revokeObjectURL = vi.fn() })
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 1080; naturalHeight = 850; decode = async () => {} })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['png'], { type: 'image/png' })))
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { share, canShare: vi.fn().mockReturnValue(true) })
    render(<ShareRecap year={2026} quarter={activity().quarters[0]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview or download recap' }))
    expect(await screen.findByRole('link', { name: 'Download PNG' })).toBeDefined()
    fireEvent.click(await screen.findByRole('button', { name: 'Share image' }))
    await waitFor(() => expect(share).toHaveBeenCalledOnce())
    expect(share.mock.calls[0][0].files[0].name).toBe('tome-tracker-2026-Q1.png')
  })
})
