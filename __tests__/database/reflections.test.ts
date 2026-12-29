// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getReflection, saveReflection } from '@/lib/reading/reflection-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
import { libraryAction } from '@/lib/books/library-actions'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Reflection tests require an enabled disposable local database.')
describe('private literary reflections', () => {
  let owner: string, other: string, target: string, first: string, second: string, authorId: string
  beforeAll(async () => {
    const users = await Promise.all(['owner', 'other', 'restore'].map(label => prisma.user.create({ data: { email: `reflection-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } })))
    ;[owner, other, target] = users.map(user => user.id)
    authorId = (await prisma.author.create({ data: { userId: owner, name: 'Reflection Writer' } })).id
    const editions = await Promise.all(['Hardcover', 'Paperback'].map(format => prisma.book.create({ data: { userId: owner, authorId, title: 'One story', source: 'MANUAL', format, condition: 'Good', readingStatus: 'READ' } })))
    ;[first, second] = editions.map(book => book.id)
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other, target].filter(Boolean) } } }); await prisma.$disconnect() })
  async function opinion(bookId: string, rating: number | null, reflection = 'My private thought') {
    const state = await getReflection(owner, bookId)
    return { workId: state.workId, readKey: state.readKey, version: state.current?.version ?? null, rating, reflection, recommend: null }
  }
  it('shares an overall opinion between editions without changing copy condition or inventing reads', async () => {
    expect((await getReflection(owner, first)).current).toBeNull()
    expect(await prisma.work.count({ where: { userId: owner } })).toBe(0)
    const saved = await saveReflection(owner, first, await opinion(first, 4.5))
    const otherEdition = await getReflection(owner, second)
    expect(otherEdition.current?.id).toBe(saved.current?.id)
    expect(otherEdition.current?.rating).toBe(4.5)
    await saveReflection(owner, second, await opinion(second, 5))
    expect(await prisma.readingReflection.count({ where: { userId: owner } })).toBe(1)
    expect(await prisma.readingSession.count({ where: { book: { userId: owner } } })).toBe(0)
    expect((await prisma.book.findUniqueOrThrow({ where: { id: first } })).condition).toBe('Good')
  })
  it('retains separate completed reread opinions and rejects an outdated reading context', async () => {
    const stale = await opinion(first, 3)
    const session = await prisma.readingSession.create({ data: { bookId: first, finishedAt: new Date(), totalPages: 100 } })
    await expect(saveReflection(owner, first, stale)).rejects.toMatchObject({ status: 409 })
    const a = await saveReflection(owner, first, await opinion(first, 3.5, 'First dated read'))
    expect(a.current?.sessionId).toBe(session.id)
    const next = await prisma.readingSession.create({ data: { bookId: first, trackedAt: new Date(Date.now() + 1000), finishedAt: new Date(Date.now() + 1000), totalPages: 100 } })
    const b = await saveReflection(owner, first, await opinion(first, 4, 'Reread changed my mind'))
    expect(b.current?.sessionId).toBe(next.id)
    expect(b.history.map(row => row.rating).sort()).toEqual([3.5, 4, 5])
  })
  it('rejects foreign access, invalid fractional ratings and stale competing changes', async () => {
    const input = await opinion(first, 4.5)
    await expect(getReflection(other, first)).rejects.toMatchObject({ status: 404 })
    await expect(saveReflection(other, first, input)).rejects.toMatchObject({ status: 404 })
    await expect(saveReflection(owner, first, { ...input, rating: 4.2 })).rejects.toThrow()
    const results = await Promise.allSettled([saveReflection(owner, first, input), saveReflection(owner, first, { ...input, rating: 2 })])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason.status).toBe(409)
  })
  it('round-trips all opinions and reading relationships with new IDs', async () => {
    const backup = await exportBackup(owner)
    await restoreBackup(target, backup)
    const restored = await exportBackup(target)
    expect(restored.reflections).toHaveLength(3)
    expect(restored.reflections.map(row => row.reflection).sort()).toEqual(backup.reflections.map(row => row.reflection).sort())
    expect(restored.reflections.every(row => !backup.reflections.some(old => old.id === row.id || old.workId === row.workId))).toBe(true)
    expect(restored.reflections.filter(row => row.sessionId).every(row => row.readKey === row.sessionId && restored.sessions.some(session => session.id === row.sessionId))).toBe(true)
  })
  it('preserves reflections during copy removal and reattaches read history on undo', async () => {
    const book = await prisma.book.findUniqueOrThrow({ where: { id: first } })
    const result = await libraryAction(owner, { action: 'remove', id: first, updatedAt: book.updatedAt.toISOString() })
    expect(await prisma.readingReflection.count({ where: { userId: owner } })).toBe(3)
    expect(await prisma.readingReflection.count({ where: { userId: owner, sessionId: { not: null } } })).toBe(0)
    if (!('undo' in result) || !result.undo) throw new Error('Expected undo token')
    await libraryAction(owner, { action: 'undo', token: result.undo.token })
    expect(await prisma.readingReflection.count({ where: { userId: owner, sessionId: { not: null } } })).toBe(2)
    expect((await getReflection(owner, first)).history).toHaveLength(3)
  })
  it('does not silently choose between ambiguous catalog works', async () => {
    const book = await prisma.book.create({ data: { userId: owner, authorId, title: 'Ambiguous story', source: 'MANUAL' } })
    await prisma.work.createMany({ data: [1, 2].map(() => ({ userId: owner, title: book.title, authorName: 'Reflection Writer' })) })
    await expect(getReflection(owner, book.id)).rejects.toMatchObject({ status: 409 })
    expect(await prisma.readingReflection.count({ where: { userId: owner } })).toBe(3)
  })
})
