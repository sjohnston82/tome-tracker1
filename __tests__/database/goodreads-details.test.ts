// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import Papa from 'papaparse'
import { prisma } from '@/lib/db'
import { parseGoodreads } from '@/lib/import/goodreads/model'
import { previewGoodreads, applyGoodreads } from '@/lib/import/goodreads/service'
import { getReadingActivity } from '@/lib/reading/activity-service'
import { recordReading } from '@/lib/reading/service'
import { getReflection, saveReflection } from '@/lib/reading/reflection-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Goodreads detail tests require an enabled disposable local database.')
let owner: string, target: string
beforeEach(async () => { const users = await Promise.all(['owner', 'target'].map(label => prisma.user.create({ data: { email: `rich-gr-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }))); [owner, target] = users.map(user => user.id) })
afterEach(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, target].filter(Boolean) } } }) })
afterAll(() => prisma.$disconnect())
const csv = (changes: Record<string, string> = {}) => Papa.unparse([{ 'Book Id': '90001', Title: 'A remembered novel', Author: 'A Writer', 'Exclusive Shelf': 'read', 'Owned Copies': '1', 'My Rating': '4.25', 'My Review': 'An ending worth remembering.', 'Private Notes': 'My private reading thought.', 'Date Read': '2024/01/01', 'Date Added': '2023/12/15', 'Read Count': '3', 'Number of Pages': '608', Bookshelves: 'read, favorites, fantasy', ...changes }])
const draft = async (changes: Record<string, string> = {}) => parseGoodreads(csv(changes), 'goodreads.csv')
describe('reviewed Goodreads reading details', () => {
  it('previews without changing books, then imports precise dates, quarter stars, notes and tags once', async () => {
    const input = await draft(), preview = await previewGoodreads(owner, input)
    expect(preview.details).toMatchObject({ dates: 1, ratings: 1, reviews: 1, notes: 1, tagBooks: 1 })
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
    const applied = await applyGoodreads(owner, preview.token)
    expect(applied.actualDetails).toMatchObject({ dates: 1, ratings: 1, reviews: 1, notes: 1, tagBooks: 1 })
    expect(applied.actualDetails?.issues.some(issue => issue.message.includes('Earlier reading sessions are not invented'))).toBe(true)
    const book = await prisma.book.findFirstOrThrow({ where: { userId: owner } })
    expect(book.tags).toEqual(['favorites', 'fantasy'])
    const sessions = await prisma.readingSession.findMany({ where: { bookId: book.id } })
    expect(sessions).toHaveLength(1); expect(sessions[0]).toMatchObject({ finishedAt: null, finishedOn: '2024-01-01', totalPages: 608, startedAt: null })
    expect(await prisma.readingLog.count({ where: { session: { bookId: book.id } } })).toBe(0)
    expect((await getReflection(owner, book.id)).current).toMatchObject({ rating: 4.25, reflection: 'An ending worth remembering.', readKey: 'overall' })
    expect(await prisma.journalEntry.count({ where: { userId: owner } })).toBe(1)
    for (const timeZone of ['America/Los_Angeles', 'Pacific/Auckland', 'UTC']) {
      const activity = await getReadingActivity(owner, 2024, timeZone)
      expect(activity.totals).toMatchObject({ books: 1, completedReads: 1, pages: 0 })
      expect(activity.days?.[0].day).toBe('2024-01-01')
      expect(activity.undatedReadBooks).toBe(0)
    }
    const rerun = await previewGoodreads(owner, input)
    expect((await applyGoodreads(owner, rerun.token)).actualDetails).toMatchObject({ dates: 0, ratings: 0, notes: 0 })
    expect(await prisma.readingSession.count({ where: { bookId: book.id } })).toBe(1)
  })
  it('preserves manual opinions, date corrections, titles and tags across a changed-title export and backup restore', async () => {
    await applyGoodreads(owner, (await previewGoodreads(owner, await draft())).token)
    const book = await prisma.book.findFirstOrThrow({ where: { userId: owner } })
    await prisma.book.update({ where: { id: book.id }, data: { title: 'My corrected title', tags: ['manual'] } })
    const current = await getReflection(owner, book.id)
    await saveReflection(owner, book.id, { workId: current.workId, readKey: current.readKey, version: current.current!.version, rating: 3.5, reflection: 'My later opinion', recommend: false })
    const session = await prisma.readingSession.findFirstOrThrow({ where: { bookId: book.id } })
    await recordReading(owner, book.id, { action: 'date', sessionId: session.id, version: session.version, finishedOn: '2024-02-01' })
    const changed = await draft({ Title: 'An updated Goodreads title' })
    const preview = await previewGoodreads(owner, changed)
    expect(preview.summary.library).toBe(0)
    const applied = await applyGoodreads(owner, preview.token)
    expect(applied.actualDetails?.issues.some(issue => issue.message.includes('saved finish date'))).toBe(true)
    expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ title: 'My corrected title', tags: ['manual'] })
    expect((await getReflection(owner, book.id)).current).toMatchObject({ rating: 3.5, reflection: 'My later opinion' })
    await restoreBackup(target, await exportBackup(owner))
    const restoredPreview = await previewGoodreads(target, changed)
    expect(restoredPreview.summary.library).toBe(0)
    await applyGoodreads(target, restoredPreview.token)
    expect(await prisma.book.count({ where: { userId: target } })).toBe(1)
    expect((await prisma.readingSession.findFirstOrThrow({ where: { book: { userId: target } } })).finishedOn).toBe('2024-02-01')
  })
  it('does not invent full dates from partial dates or sessions from reread counts, and permits opting out', async () => {
    const input = await draft({ 'Date Read': '2024/02' })
    const report = await applyGoodreads(owner, (await previewGoodreads(owner, input)).token)
    expect(report.actualDetails?.dates).toBe(0)
    expect(report.actualDetails?.issues.some(issue => issue.message.includes('month-only'))).toBe(true)
    expect(await prisma.readingSession.count({ where: { book: { userId: owner } } })).toBe(0)
    const optedOut = await draft(); optedOut.includeReadingDetails = false
    await applyGoodreads(target, (await previewGoodreads(target, optedOut)).token)
    expect(await prisma.readingReflection.count({ where: { userId: target } })).toBe(0)
    expect(await prisma.journalEntry.count({ where: { userId: target } })).toBe(0)
    expect((await prisma.book.findFirstOrThrow({ where: { userId: target } })).tags).toEqual([])
  })
  it('imports only the explicitly selected reading fields', async () => {
    const input = await draft(); input.detailFields = { ratings: false, reviews: true, notes: false, tags: false, dates: false }
    const applied = await applyGoodreads(owner, (await previewGoodreads(owner, input)).token)
    expect(applied.actualDetails).toMatchObject({ ratings: 0, reviews: 1, notes: 0, tagBooks: 0, dates: 0 })
    expect(await prisma.readingReflection.findFirstOrThrow({ where: { userId: owner } })).toMatchObject({ rating: null, reflection: 'An ending worth remembering.' })
    expect(await prisma.readingSession.count({ where: { book: { userId: owner } } })).toBe(0)
  })
  it('rejects a stale reading-detail preview instead of overwriting a new manual opinion', async () => {
    const input = await draft(); await applyGoodreads(owner, (await previewGoodreads(owner, input)).token)
    const preview = await previewGoodreads(owner, input), opinion = await prisma.readingReflection.findFirstOrThrow({ where: { userId: owner } })
    await prisma.readingReflection.update({ where: { id: opinion.id }, data: { rating: 2, version: { increment: 1 } } })
    await expect(applyGoodreads(owner, preview.token)).rejects.toMatchObject({ status: 409 })
    expect((await prisma.readingReflection.findUniqueOrThrow({ where: { id: opinion.id } })).rating).toBe(2)
  })
  it('holds conflicting repeated-row details instead of silently choosing a rating', async () => {
    const input = await draft(); input.rows.push({ ...input.rows[0], row: 3, readingDetails: { ...input.rows[0].readingDetails!, rating: '2' } })
    const preview = await previewGoodreads(owner, input)
    expect(preview.ready).toBe(true); expect(preview.summary.duplicates).toBe(1)
    const result = await applyGoodreads(owner, preview.token)
    expect(result.actualDetails?.issues.some(issue => issue.message.includes('Repeated rows disagree'))).toBe(true)
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(1)
    expect(await prisma.readingReflection.count({ where: { userId: owner } })).toBe(0)
  })
  it('imports explicitly selected non-owned reading with history, opinions and notes while leaving physical counts at zero', async () => {
    const input = await draft(); input.rows[0].destination = 'reading'; input.rows[0].readingFormat = 'EBOOK'; input.rows[0].readingAccess = 'LIBRARY'
    const preview = await previewGoodreads(owner, input); expect(preview.summary).toMatchObject({ reading: 1, library: 0 }); expect(preview.details).toMatchObject({ ratings: 1, dates: 1, notes: 1 })
    const applied = await applyGoodreads(owner, preview.token); expect(applied.actualDetails).toMatchObject({ ratings: 1, dates: 1, notes: 1 })
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0); expect(await prisma.readingItem.count({ where: { userId: owner } })).toBe(1)
    const session = await prisma.readingSession.findFirstOrThrow({ where: { readingItem: { userId: owner } } }); expect(session).toMatchObject({ bookId: null, finishedOn: '2024-01-01', totalPages: 608 })
    expect(await prisma.journalEntry.findFirstOrThrow({ where: { userId: owner } })).toMatchObject({ bookId: null, readingItemId: session.readingItemId })
    const changed = structuredClone(input); changed.rows[0].title = 'A differently exported title'; const rerun = await previewGoodreads(owner, changed); expect(rerun.summary.reading).toBe(0); await applyGoodreads(owner, rerun.token)
    await restoreBackup(target, await exportBackup(owner)); const restored = await previewGoodreads(target, changed); expect(restored.summary.reading).toBe(0); await applyGoodreads(target, restored.token)
    expect(await prisma.readingItem.count({ where: { userId: target } })).toBe(1); expect(await prisma.readingSession.count({ where: { readingItem: { userId: target } } })).toBe(1)
  })
  it('holds conflicting non-owned source opinions and never treats print page counts as audio minutes', async () => {
    const input = await draft(); input.rows[0].destination = 'reading'; input.rows[0].readingFormat = 'AUDIO'
    await applyGoodreads(owner, (await previewGoodreads(owner, input)).token)
    expect(await prisma.readingItem.findFirstOrThrow({ where: { userId: owner } })).toMatchObject({ totalUnits: null })
    expect(await prisma.readingSession.findFirstOrThrow({ where: { readingItem: { userId: owner } } })).toMatchObject({ totalPages: null })
    const conflict = await draft(); conflict.rows[0].destination = 'reading'; conflict.rows.push({ ...conflict.rows[0], row: 3, readingDetails: { ...conflict.rows[0].readingDetails!, rating: '2' } })
    const preview = await previewGoodreads(target, conflict); expect(preview.ready).toBe(false); await expect(applyGoodreads(target, preview.token)).rejects.toMatchObject({ status: 409 }); expect(await prisma.readingItem.count({ where: { userId: target } })).toBe(0)
  })
})
