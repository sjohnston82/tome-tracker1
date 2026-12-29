// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ session: vi.fn(), preview: vi.fn(), apply: vi.fn(), parse: vi.fn(), legacyExecute: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }));
vi.mock('@/lib/import/goodreads/service', () => ({ previewGoodreads: mocks.preview, applyGoodreads: mocks.apply }));
vi.mock('@/lib/import/executor', () => ({ executeImport: mocks.legacyExecute }));
import { POST } from '@/app/api/import/goodreads/route';
import { POST as legacyPreview } from '@/app/api/import/preview/route';
import { POST as legacyExecute } from '@/app/api/import/execute/route';
import { goodreadsCSV } from '../../fixtures/goodreads';
import { parseGoodreads } from '@/lib/import/goodreads/model';
const token = '11111111-1111-4111-8111-111111111111';
const req = (data: unknown, origin?: string) => new NextRequest('http://localhost/api/import/goodreads', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(data) });
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockResolvedValue({ userId: 'owner' }); mocks.apply.mockResolvedValue({ applied: true }); mocks.preview.mockResolvedValue({ ready: true }); vi.stubEnv('COLLECTION_IMPORT_ENABLED', 'true'); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
describe('Goodreads request boundaries', () => {
  it('requires a verified account and rejects forged account IDs and cross-origin writes', async () => {
    mocks.session.mockResolvedValueOnce(null); expect((await POST(req({ mode: 'apply', token }))).status).toBe(401);
    expect((await POST(req({ mode: 'apply', token, userId: 'other' }))).status).toBe(400);
    expect((await POST(req({ mode: 'apply', token }, 'https://other.example'))).status).toBe(403);
    vi.stubEnv('COLLECTION_IMPORT_ENABLED', 'false'); expect((await POST(req({ mode: 'apply', token }))).status).toBe(403);
    expect(mocks.apply).not.toHaveBeenCalled();
  });
  it('uses the account owner for staged previews and applies only a saved token', async () => {
    const draft = await parseGoodreads(goodreadsCSV(), 'books.csv');
    expect((await POST(req({ mode: 'preview', draft }))).status).toBe(200); expect(mocks.preview).toHaveBeenCalledWith('owner', draft);
    const response = await POST(req({ mode: 'apply', token })); expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('private, no-store'); expect(mocks.apply).toHaveBeenCalledWith('owner', token);
    expect((await POST(req({ mode: 'apply', token, draft }))).status).toBe(400);
  });
  it('parses uploads without creating or importing any books', async () => {
    const form = new FormData(); form.append('file', new File([goodreadsCSV()], 'books.csv'));
    const response = await POST(new NextRequest('http://localhost/api/import/goodreads', { method: 'POST', body: form }));
    expect(response.status).toBe(200); expect((await response.json()).draft.rows).toHaveLength(5);
    expect(mocks.preview).not.toHaveBeenCalled(); expect(mocks.apply).not.toHaveBeenCalled();
  });
  it('bounds requests and reports wrong files instead of treating Office zip bytes as JSON', async () => {
    const oversized = req({ mode: 'apply', token }); oversized.headers.set('content-length', '10000001'); expect((await POST(oversized)).status).toBe(413);
    const form = new FormData(); form.append('file', new File(['PK'], 'books.xlsx'));
    expect((await POST(new NextRequest('http://localhost/api/import/goodreads', { method: 'POST', body: form }))).status).toBe(400);
  });
  it('prevents Goodreads exports bypassing the ownership preview through the old CSV endpoints', async () => {
    const body = { csv: goodreadsCSV(), mapping: { title: 'Title', author: 'Author' }, format: 'csv' };
    expect((await legacyPreview(req(body))).status).toBe(400); expect((await legacyExecute(req(body))).status).toBe(400);
    expect(mocks.legacyExecute).not.toHaveBeenCalled();
  });
});
