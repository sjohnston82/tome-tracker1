// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Owned suggestion HTTP checks require an enabled disposable local database.')
describe('owned recommendations over HTTP', () => {
  let owner: string, other: string, bookId: string, foreignId: string, cookie: string
  beforeAll(async () => {
    const users = await Promise.all(['owner', 'other'].map(label => prisma.user.create({ data: { email: `owned-http-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }))); [owner, other] = users.map(user => user.id)
    cookie = `session=${await createToken({ userId: owner, email: users[0].email, role: 'USER' })}`
    const ids = await Promise.all(users.map(async user => { const author = await prisma.author.create({ data: { userId: user.id, name: 'Owned Writer' } }); return (await prisma.book.create({ data: { userId: user.id, authorId: author.id, title: user.id === owner ? 'An unread pick' : 'Another account book', readingStatus: 'UNREAD', source: 'MANUAL' } })).id })); [bookId, foreignId] = ids
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  const call = (body?: unknown, session = cookie, origin = 'http://localhost:3000') => fetch('http://localhost:3000/api/recommendations/owned', { method: body ? 'POST' : 'GET', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  it('serves private owned-unread picks and protects feedback from foreign/stale requests', async () => {
    expect((await call(undefined, '')).status).toBe(401)
    const response = await call(); expect(response.headers.get('cache-control')).toBe('private, no-store')
    const result = await response.json(); expect(result.userId).toBe(owner); expect(result.suggestions.map((book: { id: string }) => book.id)).toEqual([bookId])
    expect((await call({ revision: null, bookId: foreignId, action: 'not-for-me' })).status).toBe(404)
    const input = { revision: null, bookId, action: 'not-now' }
    expect((await call(input, cookie, 'https://other.example')).status).toBe(403)
    expect((await call(input)).status).toBe(200)
    expect((await call(input)).status).toBe(409)
    expect((await (await call()).json()).suggestions).toEqual([])
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(1)
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(0)
  })
})
