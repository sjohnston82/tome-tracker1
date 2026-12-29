// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
import { filterValues } from '@/lib/library/saved-filters'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Saved-view HTTP checks require an enabled disposable local database.')
describe('saved library views over HTTP', () => {
  let owner: string, cookie: string
  beforeAll(async () => { const user = await prisma.user.create({ data: { email: `views-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = user.id; cookie = `session=${await createToken({ userId: owner, email: user.email, role: 'USER' })}` })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: owner } }); await prisma.$disconnect() })
  const call = (body?: unknown, session = cookie, origin = 'http://localhost:3000') => fetch('http://localhost:3000/api/library/saved-filters', { method: body ? 'POST' : 'GET', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  it('protects private rules and accepts one retry-safe saved view', async () => {
    expect((await call(undefined, '')).status).toBe(401)
    const response = await call(); expect(response.headers.get('cache-control')).toBe('private, no-store')
    const input = { action: 'save', revision: null, id: null, name: 'Unread fantasy', filters: filterValues.parse({ status: 'UNREAD', genre: 'Fantasy', availability: 'home' }) }
    expect((await call(input, cookie, 'https://other.example')).status).toBe(403)
    expect((await call({ ...input, userId: 'other' })).status).toBe(400)
    expect((await call(input)).status).toBe(200)
    expect((await call(input)).status).toBe(200)
    const saved = await (await call()).json(); expect(saved.views).toHaveLength(1); expect(saved.views[0].filters.genre).toBe('Fantasy')
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
  })
})
