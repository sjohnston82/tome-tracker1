// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ session: vi.fn(), action: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }));
vi.mock('@/lib/books/library-actions', async original => ({ ...await original<typeof import('@/lib/books/library-actions')>(), libraryAction: mocks.action }));
import { POST } from '@/app/api/library/actions/route';
import { GET as template } from '@/app/api/import/excel/template/route';
beforeEach(() => { mocks.session.mockResolvedValue({ userId: 'owner' }); mocks.action.mockResolvedValue({ undone: true }); }); afterEach(() => vi.clearAllMocks());
const request = (body: unknown, headers: Record<string, string> = {}) => new NextRequest('http://localhost/api/library/actions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
describe('authenticated library actions', () => {
  it('requires a session for mutation and template download, and derives ownership from that session', async () => {
    mocks.session.mockResolvedValueOnce(null); expect((await POST(request({}))).status).toBe(401);
    mocks.session.mockResolvedValueOnce(null); expect((await template(new NextRequest('http://localhost/api/import/excel/template'))).status).toBe(401);
    const payload = { action: 'undo', token: crypto.randomUUID() }; const result = await POST(request(payload)); expect(result.headers.get('cache-control')).toBe('private, no-store'); expect(mocks.action).toHaveBeenCalledWith('owner', payload);
    expect((await POST(request({ ...payload, userId: 'foreign' }))).status).toBe(400);
  });
  it('rejects cross-site submissions, excessive bodies and invalid patch fields before mutation', async () => {
    expect((await POST(request({ action: 'undo', token: crypto.randomUUID() }, { Origin: 'https://example.com' }))).status).toBe(403);
    expect((await POST(request({ large: 'x'.repeat(100001) }))).status).toBe(413);
    expect((await POST(request({ action: 'patch', books: [], changes: { title: 'Unsolicited metadata edit' } }))).status).toBe(400);
    expect(mocks.action).not.toHaveBeenCalled();
  });
});
