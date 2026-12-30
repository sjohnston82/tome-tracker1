// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { parseAudible } from '@/lib/import/audible/model'
import { previewAudible, applyAudible, getAudibleSource } from '@/lib/import/audible/service'
import { AUDIBLE_CATALOG } from '@/lib/import/audible/catalog'
import { createReadingItem, getReadingItems } from '@/lib/reading/item-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
import { getReadingActivity } from '@/lib/reading/activity-service'
import { audibleCSV } from '../fixtures/audible'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Audible tests require an enabled disposable local database.')
const users: string[] = []; let owner: string, other: string
beforeEach(async () => { [owner, other] = await Promise.all(['owner','other'].map(async label => { const user = await prisma.user.create({ data: { email: `audible-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); users.push(user.id); return user.id })) })
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect() })
const draft = () => parseAudible(audibleCSV(), 'audible.csv')
describe('reviewed Audible audiobook imports', () => {
  it('previews without adding records, then confirms once with zero physical books and no invented history', async () => {
    const input = await draft(), preview = await previewAudible(owner, input)
    expect(preview.summary).toMatchObject({ add: 2, positions: 1 }); expect(await prisma.readingItem.count({ where: { userId: owner } })).toBe(0); expect(await prisma.work.count({ where: { userId: owner } })).toBe(0)
    await Promise.all([applyAudible(owner, preview.token), applyAudible(owner, preview.token)])
    expect(await prisma.readingItem.count({ where: { userId: owner } })).toBe(2); expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
    const items = await getReadingItems(owner); expect(items.find(item => item.readingStatus === 'READ')).toMatchObject({ format: 'AUDIO', access: 'DIGITAL', totalUnits: 1079, audioEdition: { asin: 'B000TEST01', narrators: ['Naomi Voice','Ellis Reader'] } })
    const sessions = await prisma.readingSession.findMany({ where: { readingItem: { userId: owner } }, include: { logs: true } }); expect(sessions).toHaveLength(1); expect(sessions[0]).toMatchObject({ baselinePage: 41, totalPages: 1766, source: 'audible', startedAt: null, finishedAt: null, logs: [] })
    const activity = await getReadingActivity(owner, new Date().getFullYear(), 'UTC'); expect(activity.totals).toMatchObject({ pages: 0, completedReads: 0 }); expect(activity.listeningMinutes).toBe(0); expect(activity.undatedReadBooks).toBe(1)
  })
  it('preserves manual titles, lengths, covers, statuses and positions on changed-source reruns', async () => {
    const input = await draft(); await applyAudible(owner, (await previewAudible(owner, input)).token)
    const item = (await getReadingItems(owner)).find(item => item.readingStatus === 'READING')!
    await prisma.work.update({ where: { id: item.workId }, data: { title: 'Manually corrected title' } }); await prisma.readingItem.update({ where: { id: item.id }, data: { totalUnits: 2000, coverUrl: 'https://covers.openlibrary.org/b/id/123-L.jpg', readingStatus: 'PAUSED' } })
    await prisma.readingSession.updateMany({ where: { readingItemId: item.id }, data: { baselinePage: 99, version: { increment: 1 } } })
    input.rows[1].title = 'A changed export title'; input.rows[1].duration = '30h'; input.rows[1].progress = '1h left'; input.rows[1].narrators = 'Another Reader'
    const preview = await previewAudible(owner, input); expect(preview.summary).toMatchObject({ add: 0, reuse: 2 }); expect(preview.rows[1].messages.join(' ')).toContain('Saved value kept')
    await applyAudible(owner, preview.token)
    expect(await prisma.readingItem.findUniqueOrThrow({ where: { id: item.id }, include: { work: true } })).toMatchObject({ totalUnits: 2000, readingStatus: 'PAUSED', work: { title: 'Manually corrected title' } })
    expect((await prisma.readingSession.findFirstOrThrow({ where: { readingItemId: item.id } })).baselinePage).toBe(99)
    expect((await getReadingItems(owner)).find(row => row.id === item.id)).toMatchObject({ audioEdition: { narrators: ['Rowan Voice'] } })
  })
  it('blocks stale/foreign confirmations and incomplete previews without partial imports', async () => {
    const input = await draft(), preview = await previewAudible(owner, input)
    await expect(applyAudible(other, preview.token)).rejects.toMatchObject({ status: 409 })
    await createReadingItem(owner, { requestId: crypto.randomUUID(), title: 'Intervening book', authorName: 'Writer', format: 'AUDIO', access: 'DIGITAL' })
    await expect(applyAudible(owner, preview.token)).rejects.toMatchObject({ status: 409 })
    input.rows[0].title = ''; const invalid = await previewAudible(other, input); expect(invalid.ready).toBe(false); await expect(applyAudible(other, invalid.token)).rejects.toMatchObject({ status: 409 }); expect(await prisma.readingItem.count({ where: { userId: other } })).toBe(0)
  })
  it('requires explicit reuse of a manual audiobook and keeps distinct ASIN editions separate', async () => {
    const input = await draft(), manual = await createReadingItem(owner, { requestId: crypto.randomUUID(), title: input.rows[0].title, authorName: input.rows[0].authorName, format: 'AUDIO', access: 'DIGITAL', totalUnits: 900 })
    const review = await previewAudible(owner, input); expect(review.ready).toBe(false); expect(review.rows[0].candidates[0].id).toBe(manual.item.id)
    input.rows[0].match = manual.item.id; await applyAudible(owner, (await previewAudible(owner, input)).token)
    expect((await prisma.readingItem.findUniqueOrThrow({ where: { id: manual.item.id } })).totalUnits).toBe(900)
    const another = structuredClone(input); another.rows = [{ ...another.rows[0], asin: 'B000TEST03', match: null, narrators: 'Different performance' }]
    const preview = await previewAudible(owner, another); expect(preview.summary.add).toBe(1); await applyAudible(owner, preview.token)
    expect(await prisma.readingItem.count({ where: { userId: owner } })).toBe(3)
    another.rows[0].match = manual.item.id; expect((await previewAudible(owner, another)).ready).toBe(false)
  })
  it('remaps source links and imported positions through backups so reimport remains idempotent', async () => {
    const input = await draft(); await applyAudible(owner, (await previewAudible(owner, input)).token)
    const before = (await getReadingItems(owner)).map(item => item.id)
    await restoreBackup(other, await exportBackup(owner)); const restored = await getReadingItems(other); expect(restored.every(item => !before.includes(item.id))).toBe(true)
    const preview = await previewAudible(other, input); expect(preview.summary).toMatchObject({ add: 0, reuse: 2, positions: 0 }); await applyAudible(other, preview.token)
    expect(await prisma.readingItem.count({ where: { userId: other } })).toBe(2); expect(await prisma.readingSession.count({ where: { readingItem: { userId: other } } })).toBe(1)
    expect(await prisma.collectionImport.count({ where: { userId: other, dataset: AUDIBLE_CATALOG } })).toBe(1)
  })
  it('supports opting out of listening positions and retains private source reports for review', async () => {
    const input = await draft(); input.importPosition = false; await applyAudible(owner, (await previewAudible(owner, input)).token); expect(await prisma.readingSession.count({ where: { readingItem: { userId: owner } } })).toBe(0)
    await previewAudible(owner, input); const saved = await getAudibleSource(owner); expect(saved.sources.length).toBeGreaterThan(1); expect(saved.saved?.draft.rows[0].narrators).toContain('Naomi')
    expect((await getAudibleSource(other)).saved).toBeNull(); await expect(getAudibleSource(owner, 'tome:reading-goals:2026')).rejects.toMatchObject({ status: 400 })
  })
  it('requires review when a later export loses its ASIN and can explicitly reuse the same saved audiobook', async () => {
    const input = await draft(); await applyAudible(owner, (await previewAudible(owner, input)).token)
    input.rows = [input.rows[0]]; input.rows[0].asin = ''
    const preview = await previewAudible(owner, input); expect(preview.ready).toBe(false)
    input.rows[0].match = preview.rows[0].candidates[0].id
    await applyAudible(owner, (await previewAudible(owner, input)).token)
    expect(await prisma.readingItem.count({ where: { userId: owner } })).toBe(2)
    expect((await getReadingItems(owner)).find(item => item.id === input.rows[0].match)).toMatchObject({ audioEdition: { asin: 'B000TEST01' } })
  })
})
