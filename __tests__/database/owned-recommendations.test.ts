// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getOwnedRecommendations, saveOwnedFeedback } from '@/lib/recommendations/owned-service'
import { ownedFilters } from '@/lib/recommendations/owned'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Owned suggestion tests require an enabled disposable local database.')
describe('owned recommendations persistence', () => {
  let owner: string, other: string, restore: string, ids: string[]
  beforeAll(async () => {
    const users = await Promise.all(['owner', 'other', 'restore'].map(label => prisma.user.create({ data: { email: `owned-picks-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }))); [owner, other, restore] = users.map(user => user.id)
    const author = await prisma.author.create({ data: { userId: owner, name: 'Owned Writer' } })
    ids = (await Promise.all(['UNREAD', 'UNREAD', 'READ'].map((readingStatus, index) => prisma.book.create({ data: { userId: owner, authorId: author.id, title: `Owned novel ${index}`, genres: ['Fantasy'], source: 'MANUAL', readingStatus: readingStatus as 'UNREAD' | 'READ' } })))).map(book => book.id)
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other, restore].filter(Boolean) } } }); await prisma.$disconnect() })
  it('selects only eligible own books without external lookup or metadata writes', async () => {
    const result = await getOwnedRecommendations(owner, ownedFilters.parse({}))
    expect(result.suggestions.map(book => book.id).sort()).toEqual(ids.slice(0, 2).sort())
    expect((await getOwnedRecommendations(other, ownedFilters.parse({}))).suggestions).toEqual([])
    expect(await prisma.collectionImport.count({ where: { userId: owner } })).toBe(0)
    expect(await prisma.work.count({ where: { userId: owner } })).toBe(0)
  })
  it('scopes feedback, rejects stale updates and remaps dismissals on restore', async () => {
    await expect(saveOwnedFeedback(other, { revision: null, bookId: ids[0], action: 'not-for-me' })).rejects.toMatchObject({ status: 404 })
    const feedback = await saveOwnedFeedback(owner, { revision: null, bookId: ids[0], action: 'not-for-me' })
    await expect(saveOwnedFeedback(owner, { revision: null, bookId: ids[1], action: 'not-now' })).rejects.toMatchObject({ status: 409 })
    expect((await getOwnedRecommendations(owner, ownedFilters.parse({}))).suggestions.map(book => book.id)).toEqual([ids[1]])
    await restoreBackup(restore, await exportBackup(owner))
    expect((await getOwnedRecommendations(restore, ownedFilters.parse({}))).suggestions.map(book => book.title)).toEqual(['Owned novel 1'])
    await saveOwnedFeedback(owner, { revision: feedback.revision, bookId: null, action: 'reset' })
    expect((await getOwnedRecommendations(owner, ownedFilters.parse({}))).suggestions).toHaveLength(2)
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(3)
  })
})
