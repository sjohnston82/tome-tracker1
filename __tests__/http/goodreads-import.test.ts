// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { createToken } from '@/lib/auth/jwt';
import { goodreadsCSV } from '../fixtures/goodreads';
const base = process.env.GOODREADS_TEST_URL || 'http://localhost:3000';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname) || !['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Goodreads HTTP tests require an explicitly enabled disposable local database and application.');
let owner: string, other: string, cookie: string, otherCookie: string;
beforeAll(async () => {
  const a = await prisma.user.create({ data: { email: `goodreads-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test-only' } }); owner = a.id;
  const b = await prisma.user.create({ data: { email: `goodreads-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test-only' } }); other = b.id;
  cookie = `session=${await createToken({ userId: a.id, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: b.id, email: b.email, role: 'USER' })}`;
});
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } }); await prisma.$disconnect(); });
const call = (body: unknown, session = cookie, origin = base) => fetch(`${base}/api/import/goodreads`, { method: 'POST', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
describe('Goodreads file upload over HTTP', () => {
  it('requires authentication and same-origin confirmation', async () => {
    expect((await call({ mode: 'apply', token: '11111111-1111-4111-8111-111111111111' }, '')).status).toBe(401);
    expect((await call({ mode: 'apply', token: '11111111-1111-4111-8111-111111111111' }, cookie, 'https://other.example')).status).toBe(403);
  });
  it('uploads, previews, confirms physical and wishlist destinations, and replays without duplicates', async () => {
    const form = new FormData(); form.append('file', new Blob([goodreadsCSV()], { type: 'text/csv' }), 'goodreads.csv');
    const parsed = await fetch(`${base}/api/import/goodreads`, { method: 'POST', headers: { Cookie: cookie, Origin: base }, body: form });
    expect(parsed.status).toBe(200); expect(parsed.headers.get('cache-control')).toBe('private, no-store');
    const { draft } = await parsed.json(); expect(draft.rows.map((row: any) => row.destination)).toEqual(['library', 'wishlist', 'skip', 'library', 'library']);
    const preview = await call({ mode: 'preview', draft }); expect(preview.status).toBe(200); const report = await preview.json();
    expect(report.summary).toMatchObject({ library: 3, wishlist: 1, skipped: 1 });
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(0); expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(0);
    expect((await call({ mode: 'apply', token: report.token }, otherCookie)).status).toBe(409);
    const applied = await call({ mode: 'apply', token: report.token }); expect(applied.status).toBe(200); expect(await applied.json()).toMatchObject({ applied: true, actualStatuses: { PAUSED: 0, DNF: 1, READ: 1, READING: 1, UNREAD: 0, UNKNOWN: 0 } });
    expect((await call({ mode: 'apply', token: report.token })).status).toBe(200);
    expect(await prisma.book.count({ where: { userId: owner } })).toBe(3); expect(await prisma.wishlistItem.count({ where: { userId: owner } })).toBe(1);
    expect(await prisma.book.count({ where: { userId: other } })).toBe(0);
  });
  it('keeps saved source details private and validates source selection', async () => {
    const endpoint = `${base}/api/import/goodreads`;
    expect((await fetch(endpoint)).status).toBe(401);
    const saved = await fetch(endpoint, { headers: { Cookie: cookie } });
    expect(saved.status).toBe(200); expect(saved.headers.get('cache-control')).toBe('private, no-store');
    const own = await saved.json(); expect(own.saved.draft.rows.length).toBeGreaterThan(0);
    const isolated = await fetch(endpoint, { headers: { Cookie: otherCookie } });
    expect(await isolated.json()).toMatchObject({ sources: [], saved: null });
    expect((await fetch(`${endpoint}?dataset=tome:reading-goals:2024`, { headers: { Cookie: cookie } })).status).toBe(400);
  });
});
