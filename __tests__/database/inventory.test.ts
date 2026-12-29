// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { getInventory, saveInventory } from '@/lib/library/inventory-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
import { inventoryCounts } from '@/lib/library/inventory'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Inventory tests require a disposable local database.')
const users: string[] = []; let owner: string, other: string, restore: string, bookId: string
beforeEach(async () => {
  [owner, other, restore] = await Promise.all(['owner', 'other', 'restore'].map(async label => { const user = await prisma.user.create({ data: { email: `inventory-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); users.push(user.id); return user.id }))
  const author = await prisma.author.create({ data: { userId: owner, name: 'A Writer' } }); bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A novel', isbn10: '0553579908', source: 'MANUAL', readingStatus: 'READ', loanedTo: 'Friend' } })).id
})
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect() })
const request = () => crypto.randomUUID()
describe('separate physical inventory audits', () => {
  it('resumes, scans ISBN variants and retries once without changing ownership, history or statuses', async () => {
    const original = await prisma.book.findUniqueOrThrow({ where: { id: bookId } })
    const started = await saveInventory(owner, { action: 'start', revision: null, requestId: request() })
    expect(started.copies[0].loanedTo).toBe('Friend'); expect((await getInventory(other)).state).toBeNull()
    const input = { action: 'scan', revision: started.revision, requestId: request(), code: '9780553579901' }
    const seen = await saveInventory(owner, input); expect(inventoryCounts(seen)).toMatchObject({ seen: 1, unchecked: 0 })
    expect(await saveInventory(owner, input)).toEqual(seen)
    expect((await getInventory(owner)).state?.copies[0].seenAt).toBeTruthy()
    expect(await prisma.book.findUniqueOrThrow({ where: { id: bookId } })).toEqual(original)
    expect(await prisma.readingSession.count({ where: { bookId } })).toBe(0)
  })
  it('holds unknown and ambiguous scans for explicit review and rejects stale/foreign checks', async () => {
    let state = await saveInventory(owner, { action: 'start', revision: null, requestId: request() })
    const stale = state.revision
    state = await saveInventory(owner, { action: 'scan', revision: state.revision, requestId: request(), code: '0451187849' })
    expect(state.issues).toHaveLength(1); expect(inventoryCounts(state).seen).toBe(0)
    await expect(saveInventory(owner, { action: 'check', revision: stale, requestId: request(), bookId, seen: true })).rejects.toMatchObject({ status: 409 })
    const foreign = await saveInventory(other, { action: 'start', revision: null, requestId: request() })
    await expect(saveInventory(other, { action: 'check', revision: foreign.revision, requestId: request(), bookId, seen: true })).rejects.toMatchObject({ status: 404 })
    state = await saveInventory(owner, { action: 'resolve', revision: state.revision, requestId: request(), issueId: state.issues[0].id, bookId })
    expect(inventoryCounts(state)).toMatchObject({ seen: 1, review: 0 })
    expect((await prisma.book.findUniqueOrThrow({ where: { id: bookId } })).isbn13).toBeNull()
  })
  it('holds two ISBN-equivalent copies instead of guessing which physical edition was seen', async () => {
    const first = await prisma.book.findUniqueOrThrow({ where: { id: bookId } })
    await prisma.book.create({ data: { userId: owner, authorId: first.authorId, title: 'Second edition', isbn13: '9780553579901', source: 'MANUAL' } })
    const started = await saveInventory(owner, { action: 'start', revision: null, requestId: request() })
    const scanned = await saveInventory(owner, { action: 'scan', revision: started.revision, requestId: request(), code: '9780553579901' })
    expect(inventoryCounts(scanned)).toMatchObject({ seen: 0, review: 1, total: 2 })
    expect(scanned.issues[0].candidates).toHaveLength(2)
  })
  it('archives incomplete results and remaps copy identities on restore without deleting unchecked copies', async () => {
    let state = await saveInventory(owner, { action: 'start', revision: null, requestId: request() })
    state = await saveInventory(owner, { action: 'finish', revision: state.revision, requestId: request() })
    expect(inventoryCounts(state).unchecked).toBe(1)
    await saveInventory(owner, { action: 'start', revision: state.revision, requestId: request() })
    expect((await getInventory(owner)).history).toHaveLength(1)
    await restoreBackup(restore, await exportBackup(owner)); const restored = (await getInventory(restore)).state!
    expect(restored.copies[0].bookId).not.toBe(bookId)
    const checked = await saveInventory(restore, { action: 'check', revision: restored.revision, requestId: request(), bookId: restored.copies[0].bookId, seen: true })
    expect(inventoryCounts(checked).seen).toBe(1); expect(await prisma.book.count({ where: { userId: owner } })).toBe(1)
  })
})
