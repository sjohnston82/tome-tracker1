// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Inventory HTTP checks require a disposable local database.')
describe('inventory over HTTP', () => {
  let owner: string, other: string, cookie: string, otherCookie: string
  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `audit-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id
    const b = await prisma.user.create({ data: { email: `audit-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); other = b.id
    cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}`
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  it('protects audit snapshots and never creates books from scans', async () => {
    const endpoint = 'http://localhost:3000/api/library/inventory'
    const call = (body?: unknown, session = cookie, origin = 'http://localhost:3000') => fetch(endpoint, { method: body ? 'POST' : 'GET', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    expect((await call(undefined, '')).status).toBe(401)
    const input = { action: 'start', revision: null, requestId: crypto.randomUUID() }
    expect((await call(input, cookie, 'https://evil.example')).status).toBe(403)
    const created = await call(input); expect(created.status).toBe(200); expect(created.headers.get('cache-control')).toBe('private, no-store')
    const { state } = await created.json()
    expect((await call({ action: 'scan', revision: state.revision, requestId: crypto.randomUUID(), code: '0553579908' })).status).toBe(200)
    expect(await (await call(undefined, otherCookie)).json()).toMatchObject({ state: null, history: [] })
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
  })
})
