// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Journal HTTP checks require an enabled disposable local database.')
describe('private journal over HTTP', () => {
  let owner: string, other: string, bookId: string, cookie: string, otherCookie: string
  beforeAll(async () => {
    const users = await Promise.all(['owner', 'other'].map(label => prisma.user.create({ data: { email: `journal-http-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }))); [owner, other] = users.map(user => user.id)
    cookie = `session=${await createToken({ userId: owner, email: users[0].email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: other, email: users[1].email, role: 'USER' })}`
    const author = await prisma.author.create({ data: { userId: owner, name: 'Journal Author' } })
    bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'A private notebook', source: 'MANUAL' } })).id
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  const call = (path = '', body?: unknown, session = cookie, origin = 'http://localhost:3000') => fetch(`http://localhost:3000/api/reading/journal${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  it('requires authentication and preserves private note/Markdown boundaries through real routes', async () => {
    expect((await call('', undefined, '')).status).toBe(401)
    expect((await call(`?bookId=${bookId}`, undefined, otherCookie)).status).toBe(404)
    const input = { action: 'create', bookId, sessionId: null, requestId: crypto.randomUUID(), kind: 'THOUGHT', text: '<script>Private thought</script>', page: 224, chapter: 'Twelve' }
    expect((await call('', input, cookie, 'https://foreign.example')).status).toBe(403)
    const saved = await call('', input); expect(saved.status).toBe(200); const note = await saved.json()
    expect(note.entry.userId).toBeUndefined()
    expect((await (await call('', input)).json()).entry.id).toBe(note.entry.id)
    const result = await call('?q=private&kind=THOUGHT'); expect(result.headers.get('cache-control')).toBe('private, no-store'); expect((await result.json()).entries).toHaveLength(1)
    const exported = await call('?format=markdown'); expect(exported.headers.get('content-disposition')).toContain('.md'); expect(exported.headers.get('x-content-type-options')).toBe('nosniff')
    const markdown = await exported.text(); expect(markdown).toContain('&lt;script&gt;Private thought'); expect(markdown).not.toContain('<script>'); expect(markdown).not.toContain(owner)
    expect((await (await call('', undefined, otherCookie)).json()).entries).toEqual([])
    expect((await fetch('http://localhost:3000/journal', { redirect: 'manual' })).status).toBe(307)
  })
})
