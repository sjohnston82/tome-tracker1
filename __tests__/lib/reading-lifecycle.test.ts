import { describe, expect, it } from 'vitest'
import { lifecycleEvents, pausedMilliseconds, readingState } from '@/lib/reading/lifecycle'
import { readingInput } from '@/lib/reading/validation'
import { buildReadingActivity } from '@/lib/reading/activity'

describe('reading lifecycle', () => {
  it('validates states and private reason bounds', () => {
    expect(readingInput.safeParse({ action: 'state', sessionId: crypto.randomUUID(), version: 0, state: 'PAUSED' }).success).toBe(true)
    expect(readingInput.safeParse({ action: 'state', sessionId: crypto.randomUUID(), version: 0, state: 'READ' }).success).toBe(false)
    expect(lifecycleEvents.safeParse([{ state: 'DNF', occurredAt: new Date().toISOString(), reason: 'x'.repeat(1001) }]).success).toBe(false)
    expect(readingState(undefined)).toBe('READING')
  })
  it('excludes only explicit pause intervals, including an unfinished pause', () => {
    const events = lifecycleEvents.parse([
      { state: 'PAUSED', occurredAt: '2026-01-01T12:00:00Z' },
      { state: 'READING', occurredAt: '2026-01-01T13:00:00Z' },
      { state: 'PAUSED', occurredAt: '2026-01-01T14:00:00Z' },
    ])
    expect(readingState(events)).toBe('PAUSED')
    expect(pausedMilliseconds(events, new Date('2026-01-01T14:30:00Z'))).toBe(90 * 60_000)
  })
  it('credits recorded DNF pages without counting a completion', () => {
    const activity = buildReadingActivity([{ id: 's', baselinePage: 20, finishedAt: null, book: { id: 'b', title: 'Stopped', author: { name: 'Writer' } }, logs: [{ id: 'l', page: 50, occurredAt: '2026-01-02T12:00:00Z', createdAt: '2026-01-02T12:00:00Z' }] }], 2026, 'UTC', 0, new Date('2026-02-01'))
    expect(activity.totals).toMatchObject({ pages: 30, books: 0, completedReads: 0 })
  })
})
