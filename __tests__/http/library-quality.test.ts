// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { createToken } from '@/lib/auth/jwt';
import { readExcelUpload } from '@/lib/import/excel/reader';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('HTTP checks require an explicitly enabled disposable local database.');
let owner: string, other: string, cookie: string, otherCookie: string;
beforeAll(async () => {
  const a = await prisma.user.create({ data: { email: `qol-http-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } }); owner = a.id;
  const b = await prisma.user.create({ data: { email: `qol-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'disposable' } }); other = b.id;
  cookie = `session=${await createToken({ userId: a.id, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: b.id, email: b.email, role: 'USER' })}`;
});
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } }); await prisma.$disconnect(); });
const call = (body: unknown, session = cookie, origin = 'http://127.0.0.1:3000') => fetch('http://127.0.0.1:3000/api/library/actions', { method: 'POST', headers: { Cookie: session, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
describe('quality-of-life workflows over HTTP', () => {
  it('validates authentication and foreign origin, then safely saves and undoes copy details', async () => {
    expect((await call({}, '')).status).toBe(401); expect((await call({}, cookie, 'https://example.com')).status).toBe(403);
    const author = await prisma.author.create({ data: { userId: owner, name: 'A Writer' } });
    const book = await prisma.book.create({ data: { userId: owner, authorId: author.id, title: 'HTTP quality check', source: 'MANUAL' } });
    const result = await call({ action: 'patch', books: [{ id: book.id, updatedAt: book.updatedAt.toISOString() }], changes: { shelfLocation: 'Study', loanedTo: 'Alex', loanedAt: '2026-12-24', purchasePrice: 425, currency: 'USD' } }); expect(result.status).toBe(200); expect(result.headers.get('cache-control')).toBe('private, no-store'); const body = await result.json();
    expect((await call({ action: 'undo', token: body.undo.token }, otherCookie)).status).toBe(404);
    expect((await call({ action: 'undo', token: body.undo.token })).status).toBe(200);
    expect(await prisma.book.findUnique({ where: { id: book.id } })).toMatchObject({ shelfLocation: null, loanedTo: null, loanedAt: null, purchasePrice: null });
    const fresh = (await prisma.book.findUnique({ where: { id: book.id } }))!;
    const removed = await call({ action: 'remove', id: book.id, updatedAt: fresh.updatedAt.toISOString() }); expect(removed.status).toBe(200); const deletion = await removed.json();
    expect((await call({ action: 'undo', token: deletion.undo.token })).status).toBe(200); expect(await prisma.book.count({ where: { userId: owner } })).toBe(1);
  });
  it('downloads a usable XLSX template without creating owned example books', async () => {
    expect((await fetch('http://localhost:3000/api/import/excel/template')).status).toBe(401);
    const response = await fetch('http://localhost:3000/api/import/excel/template', { headers: { Cookie: cookie } }); expect(response.status).toBe(200); expect(response.headers.get('content-disposition')).toContain('.xlsx');
    const workbook = await readExcelUpload(new Uint8Array(await response.arrayBuffer()), 'Template.xlsx'); expect(workbook.sheets[0].name).toBe('Books'); expect(workbook.sheets[0].rows).toHaveLength(1);
  });
});
