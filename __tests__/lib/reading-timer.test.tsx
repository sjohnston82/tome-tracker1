import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
vi.mock('@/lib/offline/owner', () => ({ useCacheOwner: () => 'owner' }))
import { ReadingTimerSection } from '@/components/library/reading-timer'
import { finishEstimate, measuredTick, type TimeEntry } from '@/lib/reading/timer'
import { useForegroundTimer } from '@/lib/reading/use-foreground-timer'
function Probe() { const timer = useForegroundTimer('owner', 'session', 20); return <><output>{Math.floor(timer.draft?.ms ?? 0)}:{timer.running ? 'running' : 'paused'}</output><button onClick={timer.start}>Start</button><button onClick={timer.pause}>Pause</button></> }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); sessionStorage.clear() })
describe('foreground timer and honest estimates', () => {
  it('counts short monotonic samples and excludes suspension/backwards gaps', () => { expect(measuredTick(100, 350)).toBe(250); expect(measuredTick(100, 10000)).toBe(0); expect(measuredTick(100, 50)).toBe(0) })
  it('pauses when hidden and restores a paused draft without counting time away', () => {
    vi.useFakeTimers(); let now = 0, hidden = false; vi.spyOn(performance, 'now').mockImplementation(() => now); vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    const view = render(<Probe />); fireEvent.click(screen.getByText('Start'))
    act(() => { now = 250; vi.advanceTimersByTime(250) }); expect(screen.getByText('250:running')).toBeDefined()
    act(() => { now = 10000; vi.advanceTimersByTime(250) }); expect(screen.getByText('250:running')).toBeDefined()
    act(() => { hidden = true; document.dispatchEvent(new Event('visibilitychange')) }); expect(screen.getByText('250:paused')).toBeDefined()
    view.unmount(); now += 100000; render(<Probe />); expect(screen.getByText('250:paused')).toBeDefined()
  })
  it('retains a failed measured draft and clears it after confirmed saving', async () => {
    const draft = { id: crypto.randomUUID(), ms: 60000, beganAt: '2026-12-01T00:00:00.000Z', endedAt: '2026-12-01T00:01:00.000Z', startPage: 20 }
    sessionStorage.setItem('tome-reading-timer:owner:session', JSON.stringify(draft)); let fail = true
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'POST' ? fail ? { ok: false, json: async () => ({ message: 'Save failed.' }) } : { ok: true, json: async () => ({ entry: {} }) } : { ok: true, json: async () => ({ entries: [] }) }); vi.stubGlobal('fetch', fetcher)
    const view = render(<ReadingTimerSection sessionId="session" page={20} total={100} active />)
    const details = view.container.querySelector('details')!; details.open = true; fireEvent(details, new Event('toggle'))
    fireEvent.click(await screen.findByRole('button', { name: 'Save measured interval' })); await screen.findByText('Save failed.')
    expect(JSON.parse(sessionStorage.getItem('tome-reading-timer:owner:session')!).ms).toBe(60000)
    fail = false; fireEvent.click(screen.getByRole('button', { name: 'Save measured interval' })); await waitFor(() => expect(sessionStorage.getItem('tome-reading-timer:owner:session')).toBeNull())
    const writes = fetcher.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(init!.body as string)); expect(writes[0].input.requestId).toBe(writes[1].input.requestId)
  })
  it('requires sufficient paired evidence from the same read and excludes corrected or overlapping pages', () => {
    const entries: TimeEntry[] = Array.from({ length: 3 }, (_, i) => ({ id: String(i), seconds: 400, beganAt: new Date(i * 500000).toISOString(), endedAt: new Date(i * 500000 + 400000).toISOString(), startPage: i * 10, endPage: (i + 1) * 10, source: 'measured', version: 0 }))
    expect(finishEstimate(entries.slice(0, 2), 30)).toBeNull(); expect(finishEstimate(entries, 30)).toMatchObject({ minutes: 20, intervals: 3 })
    expect(finishEstimate(entries.map(entry => ({ ...entry, source: 'manual' })), 30)).toBeNull()
    expect(finishEstimate(entries.map(entry => ({ ...entry, startPage: 0, endPage: 10 })), 30)).toBeNull()
    expect(finishEstimate(entries, null)).toBeNull()
  })
})
