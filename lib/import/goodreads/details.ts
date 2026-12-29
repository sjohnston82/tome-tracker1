import { z } from 'zod'
import { dateOnly } from '@/lib/reading/dates'
export const readingDetailsSchema = z.object({ sourceId: z.string().max(100).default(''), rating: z.string().max(30).default(''), review: z.string().max(1000000).default(''), privateNotes: z.string().max(1000000).default(''), shelves: z.string().max(5000).default(''), dateRead: z.string().max(100).default(''), dateAdded: z.string().max(100).default(''), readCount: z.string().max(30).default(''), pageCount: z.string().max(30).default('') }).strict()
export type ReadingDetails = z.infer<typeof readingDetailsSchema>
export type DetailReport = { ratings: number; reviews: number; dates: number; notes: number; tagBooks: number; issues: { row: number; title: string; bookId?: string; message: string }[] }
export const emptyDetailReport = (): DetailReport => ({ ratings: 0, reviews: 0, dates: 0, notes: 0, tagBooks: 0, issues: [] })
export function sourceReadDate(raw: string): { value: string | null; precision: 'day' | 'month' | 'year' | 'unknown' } {
  const value = raw.trim().replaceAll('/', '-')
  if (dateOnly.safeParse(value).success) return { value, precision: 'day' }
  if (/^(19|20)\d{2}$/.test(value)) return { value: null, precision: 'year' }
  if (/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value)) return { value: null, precision: 'month' }
  return { value: null, precision: 'unknown' }
}
export function normalizeReadingDetails(raw: ReadingDetails) {
  const issues: string[] = [], number = raw.rating.trim() ? Number(raw.rating) : 0
  const rating = Number.isFinite(number) && number > 0 && number <= 5 && number * 4 === Math.floor(number * 4) ? number : null
  if (raw.rating && number !== 0 && rating === null) issues.push('The source rating is invalid; it is kept in the source details for review.')
  const date = sourceReadDate(raw.dateRead)
  if (raw.dateRead && !date.value) issues.push(`The finish date “${raw.dateRead}” has ${date.precision === 'unknown' ? 'unclear' : date.precision + '-only'} precision. It is preserved but excluded from dated statistics.`)
  const review = raw.review.length <= 5000 ? raw.review : ''
  if (raw.review.length > 5000) issues.push('The review exceeds 5,000 characters. Its full text is preserved in the source details; shorten it in the row editor to import it.')
  const privateNotes = raw.privateNotes.length <= 10000 ? raw.privateNotes : ''
  if (raw.privateNotes.length > 10000) issues.push('The private note exceeds 10,000 characters and is kept for review rather than truncated.')
  const tags = [...new Set(raw.shelves.split(',').map(value => value.trim()).filter(value => value && !['read', 'currently-reading', 'to-read', 'did-not-finish', 'dnf', 'paused'].includes(value.toLowerCase())))]
  const validTags = tags.length <= 20 && tags.every(tag => tag.length <= 50)
  if (!validTags) issues.push('Custom shelves exceed the tag limits (20 tags, 50 characters each). They are preserved for review instead of being truncated.')
  const pages = /^\d+$/.test(raw.pageCount) && Number(raw.pageCount) > 0 && Number(raw.pageCount) <= 1000000 ? Number(raw.pageCount) : null
  if (raw.pageCount && raw.pageCount !== '0' && pages === null) issues.push('The source page count is invalid and has not been applied.')
  if (Number(raw.readCount) > 1) issues.push(`The source records ${raw.readCount} reads but supplies only its last finish date. Earlier reading sessions are not invented.`)
  return { rating, review, privateNotes, tags: validTags ? tags : [], date: date.value, datePrecision: date.precision, pages, issues }
}
