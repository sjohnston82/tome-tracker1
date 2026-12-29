// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getGoals, saveGoals } from '@/lib/reading/goal-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Goal tests require an enabled disposable local database.')
describe('optional account-scoped reading goals', () => {
  let owner: string, other: string
  beforeAll(async () => { const users = await Promise.all(['owner', 'other'].map(label => prisma.user.create({ data: { email: `goal-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }))); [owner, other] = users.map(user => user.id) })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  it('defaults to disabled targets, scopes by year/account and serializes competing changes', async () => {
    const blank = await getGoals(owner, 2026)
    expect(blank).toMatchObject({ revision: null, bookTarget: null, monthlyPageTarget: null })
    expect(await prisma.collectionImport.count({ where: { userId: owner } })).toBe(0)
    const results = await Promise.allSettled([saveGoals(owner, { ...blank, bookTarget: 12 }), saveGoals(owner, { ...blank, monthlyPageTarget: 300 })])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason.status).toBe(409)
    expect((await getGoals(other, 2026)).revision).toBeNull()
    expect((await getGoals(owner, 2025)).revision).toBeNull()
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
  })
  it('backs up goals without adding history and lets targets be disabled', async () => {
    const current = await getGoals(owner, 2026)
    await saveGoals(owner, { ...current, bookTarget: 24, monthlyPageTarget: 500, countRereads: false })
    await restoreBackup(other, await exportBackup(owner))
    expect(await getGoals(other, 2026)).toEqual(await getGoals(owner, 2026))
    const restored = await getGoals(other, 2026)
    expect(await saveGoals(other, { ...restored, bookTarget: null, monthlyPageTarget: null })).toMatchObject({ bookTarget: null, monthlyPageTarget: null })
    expect(await prisma.readingSession.count({ where: { book: { userId: { in: [owner, other] } } } })).toBe(0)
  })
})
