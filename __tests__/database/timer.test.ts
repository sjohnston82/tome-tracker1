// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getReadingTime, saveReadingTime } from '@/lib/reading/timer-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
import { libraryAction } from '@/lib/books/library-actions'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Timer tests require a disposable local database.')
const users: string[] = []; let owner: string, other: string, sessionId: string, bookId: string
beforeEach(async () => {
  [owner, other] = await Promise.all(['owner', 'other'].map(async label => { const user = await prisma.user.create({ data: { email: `timer-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); users.push(user.id); return user.id }))
  const author = await prisma.author.create({ data: { userId: owner, name: 'A Writer' } }); bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A novel', source: 'MANUAL', readingStatus: 'READING' } })).id
  sessionId = (await prisma.readingSession.create({ data: { bookId, totalPages: 500, trackedAt: new Date(Date.now() - 7200000) } })).id
})
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect() })
const interval = () => ({ action: 'create', requestId: crypto.randomUUID(), seconds: 600, beganAt: new Date(Date.now() - 1200000).toISOString(), endedAt: new Date(Date.now() - 600000).toISOString(), startPage: 0, endPage: 10 })
describe('measured reading time', () => {
  it('saves once without inventing page logs and permits explicit, versioned duration correction', async () => {
    const input = interval(), saved = await saveReadingTime(owner, sessionId, input)
    expect((await saveReadingTime(owner, sessionId, input)).id).toBe(saved.id)
    expect(await prisma.readingLog.count({ where: { sessionId } })).toBe(0)
    const corrected = await saveReadingTime(owner, sessionId, { action: 'edit', id: saved.id, version: 0, seconds: 300, startPage: 0, endPage: 10 })
    expect(corrected).toMatchObject({ seconds: 300, source: 'manual', version: 1 })
    await expect(saveReadingTime(owner, sessionId, { action: 'remove', id: saved.id, version: 0 })).rejects.toMatchObject({ status: 409 })
    await saveReadingTime(owner, sessionId, { action: 'remove', id: saved.id, version: corrected.version }); expect(await getReadingTime(owner, sessionId)).toHaveLength(0)
  })
  it('rejects foreign, future, overlapping and impossible durations and invalid page pairs', async () => {
    await expect(getReadingTime(other, sessionId)).rejects.toMatchObject({ status: 404 })
    await expect(saveReadingTime(other, sessionId, interval())).rejects.toMatchObject({ status: 404 })
    await expect(saveReadingTime(owner, sessionId, { ...interval(), seconds: 2000 })).rejects.toMatchObject({ status: 400 })
    await expect(saveReadingTime(owner, sessionId, { ...interval(), startPage: null })).rejects.toMatchObject({ status: 400 })
    await expect(saveReadingTime(owner, sessionId, { ...interval(), endPage: 501 })).rejects.toMatchObject({ status: 400 })
    await expect(saveReadingTime(owner, sessionId, { ...interval(), endedAt: new Date(Date.now() + 120000).toISOString() })).rejects.toMatchObject({ status: 400 })
    await saveReadingTime(owner, sessionId, interval()); await expect(saveReadingTime(owner, sessionId, interval())).rejects.toMatchObject({ status: 409 })
    expect(await getReadingTime(owner, sessionId)).toHaveLength(1)
  })
  it('round-trips timer records through backup and physical removal undo', async () => {
    await saveReadingTime(owner, sessionId, interval())
    await restoreBackup(other, await exportBackup(owner)); const restored = await prisma.readingTime.findFirstOrThrow({ where: { session: { book: { userId: other } } } }); expect(restored.sessionId).not.toBe(sessionId); expect(restored.seconds).toBe(600)
    const book = await prisma.book.findUniqueOrThrow({ where: { id: bookId } }); const removed = await libraryAction(owner, { action: 'remove', id: bookId, updatedAt: book.updatedAt.toISOString() })
    await libraryAction(owner, { action: 'undo', token: 'undo' in removed ? removed.undo.token : '' }); expect((await getReadingTime(owner, sessionId))[0].seconds).toBe(600)
  })
})
