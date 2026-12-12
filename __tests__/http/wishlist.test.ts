// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { createToken } from '@/lib/auth/jwt';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Wishlist HTTP tests require an enabled disposable localhost database');
describe('wishlist HTTP authentication and shopping lifecycle', () => {
  let owner: string, cookie: string, other: string, otherCookie: string;
  const call = (path: string, method = 'GET', body?: unknown, auth = cookie) => fetch(`http://localhost:3000${path}`, { method, headers: { ...(auth ? { Cookie: auth } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  beforeAll(async () => {
    const a = await prisma.user.create({ data: { email: `wish-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); owner = a.id;
    const b = await prisma.user.create({ data: { email: `wish-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test' } }); other = b.id;
    cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`;
    otherCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}`;
  });
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } }); await prisma.$disconnect(); });
  it('rejects anonymous access and renders the authenticated shopping page', async () => {
    expect((await call('/api/wishlist', 'GET', undefined, '')).status).toBe(401);
    expect((await call('/api/wishlist', 'POST', { title: 'x' }, '')).status).toBe(401);
    expect((await call('/api/wishlist/covers?title=Book&author=Author', 'GET', undefined, '')).status).toBe(401);
    expect((await call('/api/wishlist/covers?title=&author=Author')).status).toBe(400);
    expect((await call('/api/wishlist/other', 'DELETE', { version: 0 }, '')).status).toBe(401);
    const redirect = await fetch('http://localhost:3000/wishlist', { redirect: 'manual' }); expect(redirect.status).toBe(307);
    const page = await call('/wishlist'); expect(page.status).toBe(200); expect(await page.text()).toContain('Wishlist');
  });
  it('saves once, isolates accounts, rejects stale writes, and purchases once through real routes', async () => {
    const input = { title: 'Wishlist HTTP Book', authorName: 'Wishlist Author', note: 'A private shopping note' };
    const created = await call('/api/wishlist', 'POST', { ...input, userId: other }); expect(created.status).toBe(201);
    const { item } = await created.json();
    expect((await call('/api/wishlist', 'POST', input)).status).toBe(200);
    const list = await call('/api/wishlist'); expect(list.headers.get('cache-control')).toContain('no-store'); expect((await list.json()).items).toHaveLength(1);
    expect((await (await call('/api/wishlist', 'GET', undefined, otherCookie)).json()).items).toEqual([]);
    expect((await call(`/api/wishlist/${item.id}`, 'PATCH', { ...input, version: 0 }, otherCookie)).status).toBe(404);
    expect((await call(`/api/wishlist/${item.id}`, 'POST', { ...input, version: 0 }, otherCookie)).status).toBe(404);
    expect((await call(`/api/wishlist/${item.id}`, 'PATCH', { ...input, version: 0, note: 'Corrected note' })).status).toBe(200);
    expect((await call(`/api/wishlist/${item.id}`, 'DELETE', { version: 0 })).status).toBe(409);
    const bought = await call(`/api/wishlist/${item.id}`, 'POST', { ...input, version: 1 }); expect(bought.status).toBe(200);
    const replay = await call(`/api/wishlist/${item.id}`, 'POST', { ...input, version: 1 }); expect((await replay.json()).book.id).toBe((await bought.json()).book.id);
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(1);
    expect((await (await call('/api/wishlist')).json()).items).toEqual([]);
  });
});
