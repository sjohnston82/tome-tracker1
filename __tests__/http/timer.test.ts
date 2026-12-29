// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Timer HTTP tests require a disposable local database.')
describe('private measured time over HTTP', () => {
  let owner: string, other: string, cookie: string, otherCookie: string, sessionId: string
  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `timer-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id
    const b = await prisma.user.create({ data: { email: `timer-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); other = b.id
    cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}`
    const author = await prisma.author.create({ data: { userId: owner, name: 'Writer' } }); const book = await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'Novel', source: 'MANUAL' } }); sessionId = (await prisma.readingSession.create({ data: { bookId: book.id, trackedAt: new Date(Date.now() - 3600000) } })).id
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  it('protects session time and saves retries once without creating progress logs', async () => {
    const endpoint = 'http://localhost:3000/api/reading/time'
    expect((await fetch(`${endpoint}?sessionId=${sessionId}`)).status).toBe(401); expect((await fetch(`${endpoint}?sessionId=${sessionId}`, { headers: { Cookie: otherCookie } })).status).toBe(404)
    const input = { action: 'create', requestId: crypto.randomUUID(), seconds: 60, beganAt: new Date(Date.now() - 120000).toISOString(), endedAt: new Date(Date.now() - 60000).toISOString(), startPage: null, endPage: null }
    const call = (origin = 'http://localhost:3000') => fetch(endpoint, { method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId, input }) })
    expect((await call('https://evil.example')).status).toBe(403); expect((await call()).status).toBe(200); expect((await call()).status).toBe(200)
    const saved = await fetch(`${endpoint}?sessionId=${sessionId}`, { headers: { Cookie: cookie } }); expect(saved.headers.get('cache-control')).toBe('private, no-store'); expect((await saved.json()).entries).toHaveLength(1)
    expect(await prisma.readingLog.count({ where: { sessionId } })).toBe(0)
  })
})
