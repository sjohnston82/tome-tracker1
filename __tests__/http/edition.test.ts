// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Edition HTTP checks require an enabled disposable local database.')
describe('edition changes over HTTP', () => {
  let owner: string, other: string, book: { id: string; updatedAt: Date }, cookie: string, foreignCookie: string
  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `edition-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id
    const b = await prisma.user.create({ data: { email: `edition-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); other = b.id
    cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`; foreignCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}`
    const author = await prisma.author.create({ data: { userId: owner, name: 'A Writer' } })
    book = await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A physical copy', source: 'MANUAL' } })
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  it('rejects anonymous, foreign, forged and stale changes', async () => {
    const input = { expectedUpdatedAt: book.updatedAt.toISOString(), changes: { editionPages: 608 } }
    const call = (session = cookie, body: unknown = input, origin = 'http://localhost:3000') => fetch(`http://localhost:3000/api/books/${book.id}/edition`, { method: 'POST', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    expect((await call('')).status).toBe(401); expect((await call(foreignCookie)).status).toBe(404)
    expect((await call(cookie, input, 'https://evil.example')).status).toBe(403)
    expect((await call(cookie, { ...input, changes: { readingStatus: 'READ' } })).status).toBe(400)
    const saved = await call(); expect(saved.status).toBe(200); expect(saved.headers.get('cache-control')).toBe('private, no-store')
    expect((await call()).status).toBe(409)
    expect(await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).toMatchObject({ editionPages: 608, readingStatus: 'UNKNOWN' })
  })
})
