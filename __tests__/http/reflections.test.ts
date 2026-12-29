// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Reflection HTTP checks require an enabled disposable local database.')
describe('private reflections over HTTP', () => {
  let owner: string, other: string, bookId: string, cookie: string, foreignCookie: string
  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `reflection-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id
    const b = await prisma.user.create({ data: { email: `reflection-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); other = b.id
    cookie = `session=${await createToken({ userId: a.id, email: a.email, role: 'USER' })}`; foreignCookie = `session=${await createToken({ userId: b.id, email: b.email, role: 'USER' })}`
    const author = await prisma.author.create({ data: { userId: owner, name: 'Private Writer' } })
    bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A personal read', readingStatus: 'READ', source: 'MANUAL' } })).id
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  const call = (body?: unknown, session = cookie, origin = 'http://localhost:3000') => fetch(`http://localhost:3000/api/books/${bookId}/reflection`, { method: body ? 'POST' : 'GET', headers: { Origin: origin, Cookie: session, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  it('requires authentication and saves an optional private opinion without inventing completion dates', async () => {
    expect((await call(undefined, '')).status).toBe(401)
    expect((await call(undefined, foreignCookie)).status).toBe(404)
    const before = await call(); expect(before.headers.get('cache-control')).toBe('private, no-store')
    const state = await before.json()
    expect(await prisma.work.count({ where: { userId: owner } })).toBe(0)
    const input = { workId: state.workId, readKey: state.readKey, version: null, rating: 4.5, reflection: 'Only my account sees this.', recommend: true }
    expect((await call(input, cookie, 'https://evil.example')).status).toBe(403)
    const saved = await call(input); expect(saved.status).toBe(200)
    expect((await saved.json()).current).toMatchObject({ rating: 4.5, reflection: input.reflection })
    expect((await call(input)).status).toBe(409)
    expect(await prisma.readingSession.count({ where: { bookId } })).toBe(0)
    expect(await prisma.readingReflection.count({ where: { userId: other } })).toBe(0)
  })
})
