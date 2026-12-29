// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { correctEdition } from '@/lib/books/edition-service'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Edition tests require a disposable local database.')
const users: string[] = []; let owner: string, other: string
beforeEach(async () => { [owner, other] = await Promise.all(['owner', 'other'].map(async label => { const user = await prisma.user.create({ data: { email: `edition-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); users.push(user.id); return user.id })) })
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect() })
async function copy() { const author = await prisma.author.create({ data: { userId: owner, name: 'A Writer' } }); return prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'Novel', source: 'MANUAL', readingStatus: 'READING', coverUrl: 'https://example.test/manual.jpg', coverLocked: true, importKey: 'stable' } }) }
describe('reviewed edition corrections', () => {
  it('changes only chosen fields while preserving ownership identity, locks, original year and page logs', async () => {
    const book = await copy(), session = await prisma.readingSession.create({ data: { bookId: book.id, totalPages: 500, logs: { create: { requestId: crypto.randomUUID(), page: 224, occurredAt: new Date() } } } })
    const changed = await correctEdition(owner, book.id, { expectedUpdatedAt: book.updatedAt.toISOString(), changes: { isbn: '0-553-57990-8', editionPages: 608, publisher: 'Printed publisher', format: 'Paperback' } })
    expect(changed).toMatchObject({ id: book.id, isbn13: '9780553579901', isbn10: '0553579908', editionPages: 608, coverUrl: book.coverUrl, coverLocked: true, importKey: 'stable', publicationYear: null })
    expect(await prisma.readingSession.findUniqueOrThrow({ where: { id: session.id }, include: { logs: true } })).toMatchObject({ totalPages: 500, logs: [{ page: 224 }] })
    await restoreBackup(other, await exportBackup(owner)); expect(await prisma.book.findFirstOrThrow({ where: { userId: other } })).toMatchObject({ editionPages: 608 })
  })
  it('rejects stale/foreign/duplicate edits and locks only an explicitly selected cover', async () => {
    const book = await copy(), input = { expectedUpdatedAt: book.updatedAt.toISOString(), changes: { coverUrl: 'https://example.test/chosen.jpg' } }
    await expect(correctEdition(other, book.id, input)).rejects.toMatchObject({ status: 404 })
    const saved = await correctEdition(owner, book.id, input); expect(saved.coverLocked).toBe(true)
    await expect(correctEdition(owner, book.id, input)).rejects.toMatchObject({ status: 409 })
    await prisma.book.create({ data: { userId: owner, authorId: book.authorId, title: 'Another copy', source: 'MANUAL', isbn13: '9780553579901' } })
    await expect(correctEdition(owner, book.id, { expectedUpdatedAt: saved.updatedAt.toISOString(), changes: { isbn: '0553579908' } })).rejects.toMatchObject({ status: 409 })
    expect((await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).isbn13).toBeNull()
  })
})
