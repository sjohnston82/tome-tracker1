// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Lending HTTP tests require a disposable local database.')
describe('private loans over HTTP', () => {
  let owner: string, other: string, cookie: string, otherCookie: string, bookId: string
  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `loans-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id
    const b = await prisma.user.create({ data: { email: `loans-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); other = b.id
    cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}`
    const author = await prisma.author.create({ data: { userId: owner, name: 'A Writer' } }); bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A loaned novel', source: 'MANUAL', loanedTo: 'Private borrower', loanDueOn: '2026-12-15' } })).id
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  it('keeps borrowers and deadlines account-scoped, including copy-specific history', async () => {
    const endpoint = 'http://localhost:3000/api/library/loans'
    expect((await fetch(endpoint)).status).toBe(401)
    const own = await fetch(`${endpoint}?bookId=${bookId}`, { headers: { Cookie: cookie } }); expect(own.headers.get('cache-control')).toBe('private, no-store'); expect((await own.json()).current).toMatchObject([{ borrower: 'Private borrower', dueOn: '2026-12-15' }])
    expect(await (await fetch(endpoint, { headers: { Cookie: otherCookie } })).json()).toMatchObject({ current: [], history: [] })
    expect((await fetch(`${endpoint}?bookId=${bookId}`, { headers: { Cookie: otherCookie } })).status).toBe(404)
  })
})
