// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
import { audibleCSV } from '../fixtures/audible'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Audible HTTP tests require an enabled disposable local database.')
let owner: string, other: string, cookie: string, otherCookie: string
beforeAll(async () => { const a = await prisma.user.create({ data: { email: `audible-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }), b = await prisma.user.create({ data: { email: `audible-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id; other = b.id; cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}` })
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner,other].filter(Boolean) } } }); await prisma.$disconnect() })
const base = 'http://localhost:3000', endpoint = `${base}/api/import/audible`, call = (body: unknown, session = cookie, origin = base) => fetch(endpoint, { method: 'POST', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
describe('Audible upload and reviewed import over HTTP', () => {
  it('uploads without changing books, confirms to Other reading, replays safely and protects saved source data', async () => {
    expect((await fetch(endpoint)).status).toBe(401); expect((await call({ mode: 'apply', token: crypto.randomUUID() }, cookie, 'https://evil.example')).status).toBe(403)
    const file = new FormData(); file.append('file', new Blob([audibleCSV()], { type: 'text/csv' }), 'audible.csv')
    const parsed = await fetch(endpoint, { method: 'POST', headers: { Cookie: cookie, Origin: base }, body: file }); expect(parsed.status).toBe(200); const { draft } = await parsed.json()
    expect(await prisma.readingItem.count({ where: { userId: owner } })).toBe(0)
    const preview = await call({ mode: 'preview', draft }); expect(preview.status).toBe(200); const report = await preview.json(); expect(report.summary.add).toBe(2)
    expect((await call({ mode: 'apply', token: report.token }, otherCookie)).status).toBe(409)
    const confirmed = await call({ mode: 'apply', token: report.token }); expect(confirmed.status).toBe(200); expect(confirmed.headers.get('cache-control')).toBe('private, no-store'); expect((await call({ mode: 'apply', token: report.token })).status).toBe(200)
    expect(await prisma.readingItem.count({ where: { userId: owner } })).toBe(2); expect(await prisma.book.count({ where: { userId: owner } })).toBe(0)
    expect((await (await fetch(endpoint, { headers: { Cookie: otherCookie } })).json()).saved).toBeNull()
    const items = await fetch(`${base}/api/reading/items`, { headers: { Cookie: cookie } }); expect((await items.json()).items.some((item: any) => item.audioEdition?.narrators.includes('Naomi Voice'))).toBe(true)
  })
})
