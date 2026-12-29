// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { createToken } from '@/lib/auth/jwt';
import { excelFixture } from '../fixtures/excel';
import { suggestExcelMapping, mapExcelRows } from '@/lib/import/excel/model';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Excel HTTP tests require a disposable localhost database');
let owner: string, other: string, cookie: string, otherCookie: string;
beforeAll(async () => {
  const a = await prisma.user.create({ data: { email: `excel-http-${crypto.randomUUID()}@example.test`, passwordHash: 'test-only' } }); owner = a.id;
  const b = await prisma.user.create({ data: { email: `excel-http-other-${crypto.randomUUID()}@example.test`, passwordHash: 'test-only' } }); other = b.id;
  cookie = `session=${await createToken({ userId: owner, email: a.email, role: 'USER' })}`; otherCookie = `session=${await createToken({ userId: other, email: b.email, role: 'USER' })}`;
});
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } }); await prisma.$disconnect(); });
const call = (body: unknown, session = cookie) => fetch('http://localhost:3000/api/import/excel', { method: 'POST', headers: { Cookie: session, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
describe('Excel upload over HTTP', () => {
  it('parses a real XLSX upload, previews without adding books, confirms and replays safely', async () => {
    const form = new FormData(); form.append('file', new Blob([Buffer.from(excelFixture())]), 'Books.xlsx');
    const parsed = await fetch('http://127.0.0.1:3000/api/import/excel/parse', { method: 'POST', headers: { Cookie: cookie, Origin: 'http://127.0.0.1:3000' }, body: form }); expect(parsed.status).toBe(200); expect(parsed.headers.get('cache-control')).toBe('private, no-store');
    const workbook = await parsed.json(), sheet = workbook.sheets[0]; const rows = mapExcelRows(sheet.rows, 0, suggestExcelMapping(sheet.rows[0]), 'UNKNOWN');
    const preview = await call({ mode: 'preview', draft: { fileName: workbook.fileName, hash: workbook.hash, sheet: sheet.name, rows } }); expect(preview.status).toBe(200); const report = await preview.json(); expect(report.summary.add).toBe(1); expect(await prisma.book.count({ where: { userId: owner } })).toBe(0);
    expect((await call({ mode: 'apply', token: report.token }, otherCookie)).status).toBe(409);
    const applied = await call({ mode: 'apply', token: report.token }); expect(applied.status).toBe(200); expect(await applied.json()).toMatchObject({ applied: true, actualOwned: 1, actualStatuses: { READ: 1 }, reconciled: true });
    expect((await call({ mode: 'apply', token: report.token })).status).toBe(200); expect(await prisma.book.count({ where: { userId: owner } })).toBe(1); expect(await prisma.book.count({ where: { userId: other } })).toBe(0);
    const saved = await fetch('http://localhost:3000/api/import/excel', { headers: { Cookie: cookie } }); expect(await saved.json()).toMatchObject({ userId: owner, saved: { report: { applied: true } } });
  });
});
