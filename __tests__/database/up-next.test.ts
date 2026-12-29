// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getUpNext, saveUpNext } from '@/lib/reading/up-next-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Up Next tests require an explicitly enabled disposable local database.')
describe('owned Up Next queue', () => {
  let owner: string, other: string, restore: string, author: string, ids: string[]
  beforeAll(async () => {
    const users = await Promise.all(['owner', 'other', 'restore'].map(label => prisma.user.create({ data: { email: `queue-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } })))
    ;[owner, other, restore] = users.map(user => user.id)
    author = (await prisma.author.create({ data: { userId: owner, name: 'Queue Writer' } })).id
    ids = (await Promise.all(Array.from({ length: 6 }, (_, index) => prisma.book.create({ data: { userId: owner, authorId: author, title: `Queue ${index}`, source: 'MANUAL', readingStatus: 'UNREAD' } })))).map(book => book.id)
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other, restore].filter(Boolean) } } }); await prisma.$disconnect() })
  it('orders up to five owned unread books and rejects foreign, duplicate, oversized and stale writes', async () => {
    expect(await getUpNext(owner)).toEqual({ revision: null, bookIds: [], books: [] })
    await expect(saveUpNext(other, { revision: null, bookIds: [ids[0]] })).rejects.toMatchObject({ status: 404 })
    await expect(saveUpNext(owner, { revision: null, bookIds: ids })).rejects.toThrow()
    await expect(saveUpNext(owner, { revision: null, bookIds: [ids[0], ids[0]] })).rejects.toThrow()
    const queue = await saveUpNext(owner, { revision: null, bookIds: ids.slice(0, 5) })
    const reordered = await saveUpNext(owner, { revision: queue.revision, bookIds: [...queue.bookIds].reverse() })
    expect(reordered.books.map(book => book.id)).toEqual([...ids.slice(0, 5)].reverse())
    await expect(saveUpNext(owner, { revision: queue.revision, bookIds: [] })).rejects.toMatchObject({ status: 409 })
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(6)
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(0)
  })
  it('round-trips queue order with remapped book IDs and retains loan availability', async () => {
    await prisma.book.update({ where: { id: ids[0] }, data: { loanedTo: 'Private borrower' } })
    expect((await getUpNext(owner)).books.find(book => book.id === ids[0])?.loanedTo).toBe('Private borrower')
    await restoreBackup(restore, await exportBackup(owner))
    const old = await getUpNext(owner), restored = await getUpNext(restore)
    expect(restored.books.map(book => book.title)).toEqual(old.books.map(book => book.title))
    expect(restored.bookIds.every(id => !ids.includes(id))).toBe(true)
  })
  it('serializes competing updates and safely omits a removed physical record', async () => {
    const queue = await getUpNext(owner)
    const results = await Promise.allSettled([saveUpNext(owner, { revision: queue.revision, bookIds: [ids[0]] }), saveUpNext(owner, { revision: queue.revision, bookIds: [ids[1]] })])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    const current = await getUpNext(owner)
    await prisma.book.delete({ where: { id: current.bookIds[0] } })
    expect((await getUpNext(owner)).books).toEqual([])
    expect((await getUpNext(other)).books).toEqual([])
  })
})
