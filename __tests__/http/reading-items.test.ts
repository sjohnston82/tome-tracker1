// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Other-reading HTTP checks require a disposable local database.')
describe('non-owned reading over HTTP', () => {
  let owner: string, other: string, cookie: string, otherCookie: string
  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `other-reading-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id
    const b = await prisma.user.create({ data: { email: `other-reading-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); other = b.id
    cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}`
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  const endpoint = 'http://localhost:3000/api/reading/items'
  const call = (url: string, data?: unknown, session = cookie, origin = 'http://localhost:3000', method = 'POST') => fetch(url, { method: data ? method : 'GET', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined })
  it('protects every parent route and completes a borrowed book without changing owned totals', async () => {
    expect((await call(endpoint, undefined, '')).status).toBe(401)
    const input = { requestId: crypto.randomUUID(), title: 'Borrowed HTTP novel', authorName: 'A Writer', format: 'PRINT', access: 'LIBRARY', readingStatus: 'UNREAD', totalUnits: 100 }
    expect((await call(endpoint, input, cookie, 'https://evil.example')).status).toBe(403)
    expect((await call(endpoint, { ...input, owned: true })).status).toBe(400)
    const created = await call(endpoint, input); expect(created.status).toBe(200); const { item } = await created.json(); expect((await (await call(endpoint, input)).json()).item.id).toBe(item.id)
    for (const suffix of ['', '/reading', '/reflection', '/page-count']) expect((await call(`${endpoint}/${item.id}${suffix}`, undefined, otherCookie)).status).toBe(404)
    expect((await call(`http://localhost:3000/api/books/${item.id}`)).status).toBe(404)
    const started = await call(`${endpoint}/${item.id}/reading`, { action: 'start', page: 0, totalPages: 100 }); expect(started.status).toBe(200); const { session } = await started.json()
    const finished = await call(`${endpoint}/${item.id}/reading`, { action: 'log', sessionId: session.id, version: 0, requestId: crypto.randomUUID(), page: 100, occurredAt: new Date().toISOString(), finish: true }); expect(finished.status).toBe(200)
    const own = await call(endpoint); expect(own.headers.get('cache-control')).toBe('private, no-store'); expect((await own.json()).items[0].readingStatus).toBe('READ')
    expect((await (await call(endpoint, undefined, otherCookie)).json()).items).toEqual([])
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
    const page = await fetch('http://localhost:3000/library/reading', { headers: { Cookie: cookie } }); expect(page.status).toBe(200)
  })
})
