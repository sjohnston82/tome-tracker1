// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { dateOnly } from '@/lib/reading/dates'
import { normalizeReadingDetails, readingDetailsSchema, sourceReadDate } from '@/lib/import/goodreads/details'

describe('Goodreads source detail normalization', () => {
  it('rejects malformed and impossible dates without throwing or inventing precision', () => {
    for (const value of ['', '2024-01', 'no date', '2023-02-29', '2024-13-01', '1899-12-31']) expect(dateOnly.safeParse(value).success).toBe(false)
    expect(dateOnly.safeParse('2024-02-29').success).toBe(true)
    expect(sourceReadDate('2024/01/02')).toEqual({ value: '2024-01-02', precision: 'day' })
    expect(sourceReadDate('2024/01')).toEqual({ value: null, precision: 'month' })
    expect(sourceReadDate('2024')).toEqual({ value: null, precision: 'year' })
  })
  it('retains raw oversized text and invalid values for review rather than truncating them', () => {
    const raw = readingDetailsSchema.parse({ rating: '4.3', review: 'x'.repeat(5001), privateNotes: 'n'.repeat(10001), shelves: 'read, fantasy, fantasy', dateRead: '2024', readCount: '3', pageCount: '-4' })
    const normalized = normalizeReadingDetails(raw)
    expect(normalized).toMatchObject({ rating: null, review: '', privateNotes: '', tags: ['fantasy'], date: null, pages: null })
    expect(normalized.issues).toHaveLength(6)
    expect(raw.review).toHaveLength(5001)
    expect(raw.privateNotes).toHaveLength(10001)
  })
  it('accepts quarter stars while treating zero as unrated', () => {
    expect(normalizeReadingDetails(readingDetailsSchema.parse({ rating: '4.25' })).rating).toBe(4.25)
    expect(normalizeReadingDetails(readingDetailsSchema.parse({ rating: '0' })).rating).toBeNull()
  })
})
