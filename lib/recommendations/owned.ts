import { z } from 'zod'
import { authorIdentity } from './model'
import { ownedEditions, type ChecklistSeries } from '@/lib/series/checklist'
export const OWNED_FEEDBACK = 'tome:owned-recommendations'
const feedbackEntry = z.object({ bookId: z.string().uuid(), kind: z.enum(['not-now', 'not-for-me']), at: z.iso.datetime() }).strict()
export const ownedFeedback = z.object({ revision: z.string().uuid(), items: z.array(feedbackEntry).max(10000) }).strict().refine(value => new Set(value.items.map(item => item.bookId)).size === value.items.length, 'Duplicate recommendation feedback.')
export const ownedFeedbackInput = z.object({ revision: z.string().uuid().nullable(), bookId: z.string().uuid().nullable(), action: z.enum(['not-now', 'not-for-me', 'reset']) }).strict()
export const ownedFilters = z.object({ genre: z.string().trim().max(100).default(''), maxPages: z.number().int().min(1).max(1000000).nullable().default(null), includeUnknownLength: z.boolean().default(true), includeLoaned: z.boolean().default(false) }).strict()
export type OwnedFilters = z.infer<typeof ownedFilters>
export type OwnedCandidate = { id: string; title: string; authorName: string; readingStatus: string; coverUrl: string | null; loanedTo: string | null; genres: string[]; totalPages: number | null; workId: string | null; openLibraryId: string | null }
export type TasteSignal = { workId: string; rating: number | null; updatedAt: string; authorName: string; genres: string[] }
export type OwnedPick = OwnedCandidate & { reasons: string[]; score: number; summary?: string | null }
export function remapOwnedFeedback(input: unknown, books: Map<string, string>) {
  const state = ownedFeedback.parse(input)
  return { ...state, items: state.items.flatMap(item => books.has(item.bookId) ? [{ ...item, bookId: books.get(item.bookId)! }] : []) }
}
export function selectOwnedPicks(books: OwnedCandidate[], catalog: ChecklistSeries[], signals: TasteSignal[], feedback: z.infer<typeof ownedFeedback> | null, filters: OwnedFilters, queue: string[], now = new Date()): OwnedPick[] {
  const latest = new Map<string, TasteSignal>()
  for (const signal of [...signals].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) if (!latest.has(signal.workId) && signal.rating !== null) latest.set(signal.workId, signal)
  const liked = [...latest.values()].filter(signal => signal.rating! >= 4)
  const next = new Map<string, string>()
  for (const series of catalog) {
    const main = series.entries.filter(entry => entry.entryType === 'MAIN')
    if (main.some(entry => entry.position === null || !entry.isConfirmed)) continue
    const ordered = [...main].sort((a, b) => Number(a.position) - Number(b.position))
    const first = ordered.find(entry => !ownedEditions(entry).length || !ownedEditions(entry).every(book => book.readingStatus === 'READ'))
    if (!first || ownedEditions(first).length !== 1) continue
    for (const book of ownedEditions(first)) next.set(book.id, `Earliest unread confirmed main entry (#${first.position}) in your ${series.name} catalog; earlier main entries are marked read.`)
  }
  const candidates = books.flatMap((book): OwnedPick[] => {
    if (book.readingStatus !== 'UNREAD' || (!filters.includeLoaned && book.loanedTo)) return []
    const prior = feedback?.items.find(item => item.bookId === book.id)
    if (prior?.kind === 'not-for-me' || (prior?.kind === 'not-now' && now.getTime() - new Date(prior.at).getTime() < 7 * 86400000)) return []
    if (filters.genre && !book.genres.some(genre => genre.toLowerCase() === filters.genre.toLowerCase())) return []
    if (filters.maxPages !== null && (book.totalPages === null ? !filters.includeUnknownLength : book.totalPages > filters.maxPages)) return []
    let score = 1
    const reasons = [book.loanedTo ? 'Owned and unread; currently on loan.' : 'Owned, unread and available at home.']
    if (queue.includes(book.id)) { score += 6; reasons.push('You already placed this book in Up Next.') }
    if (next.has(book.id)) { score += 4; reasons.push(next.get(book.id)!) }
    const author = liked.find(signal => authorIdentity(signal.authorName) === authorIdentity(book.authorName))
    if (author) { score += 3; reasons.push(`You rated another work by this author ${author.rating}/5.`) }
    const genres = [...new Set(book.genres.filter(genre => liked.some(signal => signal.genres.some(other => other.toLowerCase() === genre.toLowerCase()))))]
    if (genres.length) { score += 2; reasons.push(`Shares ${genres.slice(0, 2).join(' / ')} with works you rated at least 4/5.`) }
    if (filters.maxPages !== null) reasons.push(book.totalPages === null ? 'Edition length is unknown; included because you allowed unknown lengths.' : `Your saved edition length (${book.totalPages} pages) fits your limit.`)
    if (book.totalPages === null && filters.maxPages === null) reasons.push('Edition length is not recorded.')
    return [{ ...book, score, reasons }]
  }).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
  const counts = new Map<string, number>(), picks: OwnedPick[] = []
  for (const book of candidates) { const author = authorIdentity(book.authorName); if ((counts.get(author) ?? 0) >= 2) continue; picks.push(book); counts.set(author, (counts.get(author) ?? 0) + 1); if (picks.length === 6) break }
  return picks
}
