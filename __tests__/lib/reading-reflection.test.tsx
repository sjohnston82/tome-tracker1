import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ReadingReflection } from '@/components/library/reading-reflection'
import { reflectionInput } from '@/lib/reading/reflections'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('optional private reflection', () => {
  it('accepts half stars, preserves a failed draft and clears its dirty state after saving', async () => {
    let fail = true
    const result = { current: null, history: [], workId: null, readKey: 'overall', workTitle: 'A story' }
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) return { ok: true, json: async () => result }
      const body = JSON.parse(String(init.body))
      return fail ? { ok: false, json: async () => ({ message: 'Please retry.' }) } : { ok: true, json: async () => ({ ...result, current: { ...body, id: 'rating', version: 0 }, history: [{ ...body, id: 'rating' }] }) }
    })
    vi.stubGlobal('fetch', fetcher)
    render(<ReadingReflection bookId="book" />)
    await screen.findByLabelText('Your rating')
    expect((screen.getByRole('button', { name: 'Save reflection' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Your rating'), { target: { value: '4.5' } })
    fireEvent.change(screen.getByLabelText('Your reflection'), { target: { value: 'A memorable ending' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save reflection' }))
    await screen.findByRole('alert')
    expect((screen.getByLabelText('Your reflection') as HTMLTextAreaElement).value).toBe('A memorable ending')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Save reflection' }))
    await screen.findByText('Reflection saved.')
    expect((screen.getByRole('button', { name: 'Save reflection' }) as HTMLButtonElement).disabled).toBe(true)
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toMatchObject({ rating: 4.5, recommend: null, reflection: 'A memorable ending', readKey: 'overall' })
  })
  it('keeps unrated distinct from zero and rejects unsupported score values', () => {
    const input = { workId: null, readKey: 'overall', version: null, rating: null, reflection: '', recommend: null }
    expect(reflectionInput.safeParse(input).success).toBe(true)
    expect(reflectionInput.safeParse({ ...input, rating: 0 }).success).toBe(false)
    expect(reflectionInput.safeParse({ ...input, rating: 4.2 }).success).toBe(false)
  })
})
