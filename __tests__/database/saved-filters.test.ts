// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getSavedFilters, changeSavedFilters } from '@/lib/library/saved-filter-service'
import { filterValues } from '@/lib/library/saved-filters'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Saved-filter tests require an enabled disposable local database.')
describe('saved dynamic library views', () => {
  let owner: string, other: string, target: string
  beforeAll(async () => { const users = await Promise.all(['owner', 'other', 'restore'].map(label => prisma.user.create({ data: { email: `filters-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }))); [owner, other, target] = users.map(user => user.id) })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other, target].filter(Boolean) } } }); await prisma.$disconnect() })
  it('saves an identical retry once, validates unique names and rejects stale changes', async () => {
    expect(await getSavedFilters(owner)).toEqual({ revision: null, views: [] })
    const input = { action: 'save' as const, revision: null, id: null, name: 'Unread fantasy at home', filters: filterValues.parse({ status: 'UNREAD', genre: 'Fantasy', availability: 'home' }) }
    const [a, b] = await Promise.all([changeSavedFilters(owner, input), changeSavedFilters(owner, input)])
    expect(a.views[0].id).toBe(b.views[0].id)
    expect((await getSavedFilters(owner)).views).toHaveLength(1)
    await expect(changeSavedFilters(owner, { ...input, filters: filterValues.parse({}) })).rejects.toMatchObject({ status: 409 })
    await expect(changeSavedFilters(owner, { ...input, name: 'Other view' })).rejects.toMatchObject({ status: 409 })
    const current = await getSavedFilters(owner)
    await expect(changeSavedFilters(owner, { ...input, revision: current.revision, name: 'UNREAD FANTASY AT HOME', filters: filterValues.parse({}) })).rejects.toMatchObject({ status: 409 })
    expect((await getSavedFilters(other)).views).toEqual([])
    await expect(changeSavedFilters(other, { action: 'remove', revision: null, id: current.views[0].id })).rejects.toMatchObject({ status: 404 })
  })
  it('updates rules, restores them without books and removes only the selected view', async () => {
    const current = await getSavedFilters(owner)
    const updated = await changeSavedFilters(owner, { action: 'save', revision: current.revision, id: current.views[0].id, name: 'Fantasy on loan', filters: filterValues.parse({ genre: 'Fantasy', availability: 'loan' }) })
    await restoreBackup(target, await exportBackup(owner))
    expect(await getSavedFilters(target)).toEqual(updated)
    await changeSavedFilters(owner, { action: 'remove', revision: updated.revision, id: updated.views[0].id })
    expect((await getSavedFilters(owner)).views).toEqual([])
    expect((await getSavedFilters(target)).views).toHaveLength(1)
    expect(await prisma.book.count({ where: { userId: { in: [owner, other, target] } } })).toBe(0)
  })
})
