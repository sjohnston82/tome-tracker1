// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { actionSchema, libraryAction } from '@/lib/books/library-actions'
import { exportBackup, restoreBackup } from '@/lib/backup/service'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Loan tests require a disposable local database.')
const users: string[] = []; let owner: string, other: string, bookId: string
beforeEach(async () => {
  [owner, other] = await Promise.all(['owner', 'other'].map(async label => { const user = await prisma.user.create({ data: { email: `loans-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); users.push(user.id); return user.id }))
  const author = await prisma.author.create({ data: { userId: owner, name: 'A Writer' } }); bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A novel', source: 'MANUAL', readingStatus: 'READ' } })).id
})
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); await prisma.$disconnect() })
async function patch(changes: object, userId = owner) { const book = await prisma.book.findUniqueOrThrow({ where: { id: bookId } }); return libraryAction(userId, actionSchema.parse({ action: 'patch', books: [{ id: bookId, updatedAt: book.updatedAt.toISOString() }], changes })) }
describe('retained loan history', () => {
  it('tracks successive loans, deadlines and returns without changing reading status, and undoes exactly', async () => {
    await patch({ loanedTo: 'Friend', loanedAt: '2026-12-01', loanDueOn: '2026-12-15' })
    expect(await prisma.loan.findFirstOrThrow({ where: { userId: owner } })).toMatchObject({ borrower: 'Friend', loanedOn: '2026-12-01', dueOn: '2026-12-15', returnedAt: null })
    const returned = await patch({ loanedTo: null })
    expect((await prisma.loan.findFirstOrThrow({ where: { userId: owner } })).returnedAt).not.toBeNull()
    expect(await prisma.book.findUniqueOrThrow({ where: { id: bookId } })).toMatchObject({ loanedTo: null, loanDueOn: null, readingStatus: 'READ' })
    await libraryAction(owner, { action: 'undo', token: ('undo' in returned ? returned.undo.token : '') })
    expect((await prisma.loan.findFirstOrThrow({ where: { userId: owner } })).returnedAt).toBeNull()
    await patch({ loanedTo: null }); await patch({ loanedTo: 'Another friend', loanedAt: null, loanDueOn: null })
    expect(await prisma.loan.count({ where: { userId: owner } })).toBe(2)
    expect(await prisma.readingSession.count({ where: { bookId } })).toBe(0)
  })
  it('preserves legacy loans and deleted-copy history with remove undo and backup ID remapping', async () => {
    await prisma.book.update({ where: { id: bookId }, data: { loanedTo: 'Legacy borrower' } })
    await patch({ loanedTo: null })
    const loan = await prisma.loan.findFirstOrThrow({ where: { userId: owner } }); expect(loan.loanedOn).toBeNull(); expect(loan.returnedAt).not.toBeNull()
    const book = await prisma.book.findUniqueOrThrow({ where: { id: bookId } })
    const removed = await libraryAction(owner, { action: 'remove', id: bookId, updatedAt: book.updatedAt.toISOString() })
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loan.id } })).bookId).toBeNull()
    await libraryAction(owner, { action: 'undo', token: ('undo' in removed ? removed.undo.token : '') })
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loan.id } })).bookId).toBe(bookId)
    await restoreBackup(other, await exportBackup(owner)); const restored = await prisma.loan.findFirstOrThrow({ where: { userId: other } })
    expect(restored.bookId).not.toBe(bookId); expect(restored.bookKey).toBe(restored.bookId); expect(restored.borrower).toBe('Legacy borrower')
  })
  it('rejects invalid deadlines, foreign writes and stale return retries without duplicate history', async () => {
    await expect(patch({ loanedTo: 'Friend', loanedAt: '2026-12-15', loanDueOn: '2026-12-01' })).rejects.toMatchObject({ status: 400 })
    await expect(patch({ loanDueOn: '2026-12-15' })).rejects.toMatchObject({ status: 400 })
    await expect(patch({ loanedTo: 'Other' }, other)).rejects.toMatchObject({ status: 404 })
    expect(await prisma.loan.count({ where: { userId: owner } })).toBe(0)
    await patch({ loanedTo: 'Friend' }); await expect(patch({ loanedTo: 'Different borrower' })).rejects.toMatchObject({ status: 400 }); const book = await prisma.book.findUniqueOrThrow({ where: { id: bookId } })
    const input = actionSchema.parse({ action: 'patch', books: [{ id: bookId, updatedAt: book.updatedAt.toISOString() }], changes: { loanedTo: null } })
    await libraryAction(owner, input); await expect(libraryAction(owner, input)).rejects.toMatchObject({ status: 409 })
    expect(await prisma.loan.count({ where: { userId: owner } })).toBe(1)
  })
})
