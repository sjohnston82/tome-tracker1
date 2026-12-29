// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Goal HTTP checks require an enabled disposable local database.')
describe('reading-goal HTTP boundary', () => {
  let owner: string, cookie: string
  beforeAll(async () => { const user = await prisma.user.create({ data: { email: `goal-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = user.id; cookie = `session=${await createToken({ userId: owner, email: user.email, role: 'USER' })}` })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: owner } }); await prisma.$disconnect() })
  const call = (body?: unknown, session = cookie, origin = 'http://localhost:3000') => fetch('http://localhost:3000/api/reading/goals?year=2026', { method: body ? 'POST' : 'GET', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  it('rejects anonymous/cross-site/stale saves and preserves private optional targets', async () => {
    expect((await call(undefined, '')).status).toBe(401)
    const response = await call(); expect(response.headers.get('cache-control')).toBe('private, no-store')
    const input = { ...await response.json(), bookTarget: 12, monthlyPageTarget: 500 }
    expect((await call(input, cookie, 'https://foreign.example')).status).toBe(403)
    expect((await call({ ...input, userId: 'someone-else' })).status).toBe(400)
    expect((await call(input)).status).toBe(200)
    expect((await call(input)).status).toBe(409)
    expect((await (await call()).json()).bookTarget).toBe(12)
  })
})
