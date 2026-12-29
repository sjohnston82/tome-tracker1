import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { buildReadingActivity } from '@/lib/reading/activity'
import { goalInput, goalProgress, validGoalReport } from '@/lib/reading/goals'
import { GoalEditor } from '@/components/library/reading-goals'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const activity = buildReadingActivity([1, 2].map(index => ({ id: `s${index}`, baselinePage: 100, finishedAt: `2026-01-0${index}T12:00:00Z`, book: { id: 'one-book', title: 'Reread', author: { name: 'Writer' } }, logs: [{ id: `l${index}`, page: 130, occurredAt: `2026-01-0${index}T12:00:00Z`, createdAt: `2026-01-0${index}T12:00:00Z` }] })), 2026, 'UTC', 150, new Date('2026-01-03'))
const blank = { year: 2026, revision: null, bookTarget: null, monthlyPageTarget: null, countRereads: true }
describe('honest reading goals', () => {
  it('counts rereads only when selected, excludes baselines/undated history and clamps progress', () => {
    const goals = { ...blank, bookTarget: 1, monthlyPageTarget: 50 }
    expect(goalProgress(goals, activity, 1)).toEqual({ books: 2, pages: 60, bookPercent: 100, pagePercent: 100 })
    expect(goalProgress({ ...goals, countRereads: false }, activity, 1).books).toBe(1)
    expect(goalProgress(blank, activity, 2)).toMatchObject({ pages: 0, bookPercent: null, pagePercent: null })
    expect(goalInput.safeParse({ ...blank, bookTarget: 0 }).success).toBe(false)
    expect(validGoalReport('tome:reading-goals:2025', { ...goals, revision: crypto.randomUUID() })).toBe(false)
  })
  it('saves optional targets, preserves failed changes and shows achieved totals', async () => {
    let fail = true
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) return { ok: true, json: async () => blank }
      return fail ? { ok: false, json: async () => ({ message: 'Retry goals.' }) } : { ok: true, json: async () => ({ ...JSON.parse(String(init.body)), revision: crypto.randomUUID() }) }
    })
    vi.stubGlobal('fetch', fetcher)
    render(<GoalEditor activity={activity} />)
    await screen.findByLabelText('Finished-book target for 2026')
    expect(screen.queryByRole('progressbar')).toBeNull()
    fireEvent.change(screen.getByLabelText('Finished-book target for 2026'), { target: { value: '12' } })
    fireEvent.change(screen.getByLabelText('Monthly logged-page target'), { target: { value: '300' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goals' }))
    await screen.findByRole('alert')
    expect((screen.getByLabelText('Monthly logged-page target') as HTMLInputElement).value).toBe('300')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Save goals' }))
    await screen.findByText('Reading goals saved.')
    expect(screen.getByRole('progressbar', { name: 'Annual reading goal' }).getAttribute('value')).toBe('2')
    expect(screen.getByRole('progressbar', { name: 'Monthly page goal' }).getAttribute('value')).toBe('60')
    expect(screen.getByText(/150 historical Read books/)).toBeDefined()
  })
})
