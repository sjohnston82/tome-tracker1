// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createReadingItem, getReadingItems, setItemPlan } from '@/lib/reading/item-service'
import { getReading, recordReading } from '@/lib/reading/service'
import { readingInput } from '@/lib/reading/validation'
import { getReadingActivity } from '@/lib/reading/activity-service'
import { getReflection, saveReflection } from '@/lib/reading/reflection-service'
import { getJournal, saveJournal } from '@/lib/reading/journal-service'
import { journalInput, journalQuery } from '@/lib/reading/journal'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
import { wishlistIdentity } from '@/lib/wishlist/validation'
import { getShoppingSnapshot } from '@/lib/shopping/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Non-owned reading tests require a disposable local database.')
const users: string[] = []; let owner: string, other: string
beforeEach(async () => { [owner, other] = await Promise.all(['owner', 'other'].map(async label => { const user = await prisma.user.create({ data: { email: `reading-item-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); users.push(user.id); return user.id })) })
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect() })
const input = (title = 'A borrowed novel', format = 'PRINT') => ({ requestId: crypto.randomUUID(), title, authorName: 'A Writer', format, access: 'LIBRARY', totalUnits: 500, readingStatus: 'UNREAD' })
const write = (id: string, data: object) => recordReading(owner, id, readingInput.parse(data), 'item')
describe('reading separately from physical ownership', () => {
  it('reuses a reading identity without creating an owned copy and supports progress, pause, finish and reread', async () => {
    const request = input(), { item } = await createReadingItem(owner, request)
    expect((await createReadingItem(owner, request)).created).toBe(false); expect((await createReadingItem(owner, { ...request, requestId: crypto.randomUUID() })).item.id).toBe(item.id)
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0); expect(await getReading(other, item.id, 'item')).toBeNull(); expect(await getReading(owner, item.id)).toBeNull()
    let session = (await write(item.id, { action: 'start', page: 0, totalPages: 500 })).session
    expect(session).toMatchObject({ bookId: null, readingItemId: item.id })
    session = (await write(item.id, { action: 'state', sessionId: session.id, version: session.version, state: 'PAUSED' })).session
    await expect(write(item.id, { action: 'log', sessionId: session.id, version: session.version, requestId: crypto.randomUUID(), page: 20, occurredAt: new Date().toISOString() })).rejects.toMatchObject({ status: 409 })
    session = (await write(item.id, { action: 'state', sessionId: session.id, version: session.version, state: 'READING' })).session
    await write(item.id, { action: 'log', sessionId: session.id, version: session.version, requestId: crypto.randomUUID(), page: 100, occurredAt: new Date().toISOString(), finish: true })
    const state = (await getReadingItems(owner))[0]; expect(state.readingStatus).toBe('READ')
    const activity = await getReadingActivity(owner, new Date().getUTCFullYear(), 'UTC'); expect(activity.totals).toMatchObject({ pages: 100, completedReads: 1 }); expect(activity.days?.flatMap(day => day.finished)[0].bookId).toBe(`reading-item:${item.id}`)
    await setItemPlan(owner, item.id, state.version, 'UNREAD'); expect((await write(item.id, { action: 'start', page: 0, totalPages: 500 })).session.id).not.toBe(session.id)
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
  })
  it('keeps audio minutes out of page goals and completion counts honest for unknown historic dates', async () => {
    const { item } = await createReadingItem(owner, input('An audiobook', 'AUDIO'))
    const session = (await write(item.id, { action: 'start', page: 10, totalPages: 500 })).session
    await write(item.id, { action: 'log', sessionId: session.id, version: 0, requestId: crypto.randomUUID(), page: 40, occurredAt: new Date().toISOString(), finish: true })
    await createReadingItem(owner, { ...input('An old library book'), readingStatus: 'READ' })
    const activity = await getReadingActivity(owner, new Date().getUTCFullYear(), 'UTC'); expect(activity.totals).toMatchObject({ pages: 0, completedReads: 1 }); expect(activity.listeningMinutes).toBe(30); expect(activity.undatedReadBooks).toBe(1)
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
  })
  it('shares work opinions, scopes private journals, and restores the entire reading graph with fresh IDs', async () => {
    const { item } = await createReadingItem(owner, { ...input(), readingStatus: 'READ', finishedOn: '2024-02-01' })
    const context = await getReflection(owner, item.id, 'item'); await saveReflection(owner, item.id, { workId: context.workId, readKey: context.readKey, version: null, rating: 4.25, reflection: 'Private borrowed-book reaction', recommend: true }, 'item')
    await saveJournal(owner, journalInput.parse({ action: 'create', bookId: item.id, sessionId: null, requestId: crypto.randomUUID(), kind: 'THOUGHT', text: 'A private note', page: null, chapter: null }))
    expect((await getJournal(owner, journalQuery.parse({ bookId: item.id }))).entries[0]).toMatchObject({ bookId: null, readingItemId: item.id })
    await expect(getJournal(other, journalQuery.parse({ bookId: item.id }))).rejects.toMatchObject({ status: 404 })
    await restoreBackup(other, await exportBackup(owner)); const restored = (await getReadingItems(other))[0]; expect(restored.id).not.toBe(item.id); expect((await getReading(other, restored.id, 'item'))?.session?.finishedOn).toBe('2024-02-01')
    expect((await getReflection(other, restored.id, 'item')).current?.rating).toBe(4.25); expect((await getJournal(other, journalQuery.parse({ bookId: restored.id }))).entries[0].readingItemId).toBe(restored.id)
    expect(await prisma.book.count({ where: { userId: other } })).toBe(0)
  })
  it('does not fill a series ownership checklist or remove a shopping target for a borrowed work', async () => {
    const { item } = await createReadingItem(owner, input())
    const series = await prisma.series.create({ data: { userId: owner, name: 'An unowned series', entries: { create: { workId: item.workId, position: 1, entryType: 'MAIN', isConfirmed: true } } } })
    expect((await prisma.seriesEntry.findFirstOrThrow({ where: { seriesId: series.id }, include: { work: { include: { editions: true } } } })).work.editions).toHaveLength(0)
    const wish = await prisma.wishlistItem.create({ data: { userId: owner, title: item.work.title, authorName: item.work.authorName, identity: wishlistIdentity(item.work.title, item.work.authorName) } })
    const shopping = await getShoppingSnapshot(owner); expect(shopping.books).toHaveLength(0); expect(shopping.items.find(row => row.wishlist?.id === wish.id)?.ownedBookId).toBeNull()
    await expect(setItemPlan(other, item.id, item.version, 'UNREAD')).rejects.toMatchObject({ status: 404 })
  })
})
