// @vitest-environment node
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ session: vi.fn(), preview: vi.fn(), apply: vi.fn(), parse: vi.fn(), saved: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }));
vi.mock('@/lib/db', () => ({ prisma: { collectionImport: { findUnique: mocks.saved } } }));
vi.mock('@/lib/import/excel/service', () => ({ EXCEL_STAGE: 'excel-import:preview', previewExcelImport: mocks.preview, applyExcelImport: mocks.apply }));
vi.mock('@/lib/import/excel/reader', () => ({ readExcelUpload: mocks.parse }));
import { GET, POST } from '@/app/api/import/excel/route';
import { POST as PARSE } from '@/app/api/import/excel/parse/route';
const token = '11111111-1111-4111-8111-111111111111';
const request = (data: unknown, origin?: string) => new NextRequest('http://localhost/api/import/excel', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(data) });
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockResolvedValue({ userId: 'owner' }); mocks.apply.mockResolvedValue({ applied: true }); mocks.saved.mockResolvedValue(null); vi.stubEnv('COLLECTION_IMPORT_ENABLED', 'true'); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
describe('Excel request boundaries', () => {
  it('requires authentication before workbook parsing, staging, applying or reading saved reports', async () => {
    mocks.session.mockResolvedValue(null);
    expect((await PARSE(request({}))).status).toBe(401); expect((await POST(request({ mode: 'apply', token }))).status).toBe(401); expect((await GET(new NextRequest('http://localhost/api/import/excel'))).status).toBe(401); expect(mocks.parse).not.toHaveBeenCalled(); expect(mocks.apply).not.toHaveBeenCalled();
  });
  it('keeps imports gated and rejects cross-origin submissions', async () => {
    vi.stubEnv('COLLECTION_IMPORT_ENABLED', 'false'); expect((await POST(request({ mode: 'apply', token }))).status).toBe(403);
    vi.stubEnv('COLLECTION_IMPORT_ENABLED', 'true'); expect((await POST(request({ mode: 'apply', token }, 'https://other.example'))).status).toBe(403); expect(mocks.apply).not.toHaveBeenCalled();
  });
  it('uses the verified owner, prevents forged owners and marks responses private', async () => {
    const response = await POST(request({ mode: 'apply', token })); expect(mocks.apply).toHaveBeenCalledWith('owner', token); expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect((await POST(request({ mode: 'apply', token, userId: 'other' }))).status).toBe(400);
    const saved = await GET(new NextRequest('http://localhost/api/import/excel?userId=other')); expect(saved.headers.get('cache-control')).toBe('private, no-store'); expect(mocks.saved.mock.calls[0][0].where.userId_dataset.userId).toBe('owner');
  });
  it('checks the public Host when Next uses an internal request hostname', async () => {
    const local = new NextRequest('http://localhost/api/import/excel', { method: 'POST', headers: { origin: 'http://127.0.0.1:3000', host: '127.0.0.1:3000', 'x-forwarded-proto': 'http' }, body: JSON.stringify({ mode: 'apply', token }) });
    expect((await POST(local)).status).toBe(200);
    const foreign = new NextRequest('http://localhost/api/import/excel', { method: 'POST', headers: { origin: 'https://other.example', host: '127.0.0.1:3000' }, body: JSON.stringify({ mode: 'apply', token }) }); expect((await POST(foreign)).status).toBe(403);
  });
  it('bounds the body before parsing and handles wrong uploads clearly', async () => {
    const large = new NextRequest('http://localhost/api/import/excel', { method: 'POST', headers: { 'content-length': '4000000' }, body: '{}' }); expect((await POST(large)).status).toBe(413);
    const form = new FormData(); form.append('file', 'not a file'); const response = await PARSE(new NextRequest('http://localhost/api/import/excel/parse', { method: 'POST', body: form })); expect(response.status).toBe(400); expect(mocks.parse).not.toHaveBeenCalled();
  });
});
