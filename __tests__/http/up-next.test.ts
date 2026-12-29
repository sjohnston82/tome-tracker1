// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { createToken } from '@/lib/auth/jwt'
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Queue HTTP checks require an enabled disposable local database.')
describe('Up Next HTTP workflow', () => {
  let owner: string, other: string, cookie: string, bookId: string
  beforeAll(async () => {
    const user = await prisma.user.create({ data: { email: `queue-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = user.id
    other = (await prisma.user.create({ data: { email: `queue-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } })).id
    cookie = `session=${await createToken({ userId: owner, email: user.email, role: 'USER' })}`
    const author = await prisma.author.create({ data: { userId: owner, name: 'Queue Author' } })
    bookId = (await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'An owned unread book', source: 'MANUAL', readingStatus: 'UNREAD' } })).id
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other].filter(Boolean) } } }); await prisma.$disconnect() })
  const call = (body?: unknown, signed = true) => fetch('http://localhost:3000/api/reading/up-next', { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', ...(signed ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined })
  it('saves a private queue through real routes without adding wishlist or library records', async () => {
    expect((await call(undefined, false)).status).toBe(401)
    const response = await call(); expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect((await response.json()).bookIds).toEqual([])
    const saved = await call({ revision: null, bookIds: [bookId] }); expect(saved.status).toBe(200)
    const queue = await saved.json(); expect(queue.books[0].title).toBe('An owned unread book')
    expect((await call({ revision: null, bookIds: [] })).status).toBe(409)
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(1)
    expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(0)
    expect(await prisma.collectionImport.count({ where: { userId: other } })).toBe(0)
  })
})
