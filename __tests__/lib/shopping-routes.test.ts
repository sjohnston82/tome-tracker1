// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ session: vi.fn(), get: vi.fn(), buy: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }));
vi.mock('@/lib/shopping/service', () => ({ getShoppingSnapshot: mocks.get, purchaseShopping: mocks.buy }));
import { GET, POST } from '@/app/api/shopping/route';
import { middleware } from '@/middleware';
const id = '11111111-1111-4111-8111-111111111111';
const body = { target: { kind: 'work', id, version: 'a'.repeat(64) }, input: { title: 'A Novel', authorName: 'A Writer' } };
const req = (data = body) => new NextRequest('http://localhost/api/shopping', { method: 'POST', body: JSON.stringify(data) });
beforeEach(() => { vi.resetAllMocks(); mocks.session.mockResolvedValue({ userId: 'owner' }); mocks.get.mockResolvedValue({ userId: 'owner', items: [], books: [] }); mocks.buy.mockResolvedValue({ id: 'book' }); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());
describe('shopping authentication and request validation', () => {
  it('requires authentication for reading and purchasing', async () => {
    mocks.session.mockResolvedValue(null); expect((await GET(new NextRequest('http://localhost/api/shopping'))).status).toBe(401); expect((await POST(req())).status).toBe(401); expect(mocks.get).not.toHaveBeenCalled(); expect(mocks.buy).not.toHaveBeenCalled();
  });
  it('protects the shopping page itself before any private UI is rendered', async () => {
    const response = await middleware(new NextRequest('http://localhost/shopping'));
    expect(response.status).toBe(307); expect(new URL(response.headers.get('location')!).searchParams.get('redirect')).toBe('/shopping');
  });
  it('uses the session owner and prevents private snapshots being cached by intermediaries', async () => {
    const response = await GET(new NextRequest('http://localhost/api/shopping?userId=other'));
    expect(mocks.get).toHaveBeenCalledWith('owner'); expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect((await POST(req())).status).toBe(200); expect(mocks.buy.mock.calls[0][0]).toBe('owner');
  });
  it('rejects cross-origin purchase submissions before writing', async () => {
    const request = new NextRequest('http://localhost/api/shopping', { method: 'POST', headers: { origin: 'https://outside.example' }, body: JSON.stringify(body) });
    expect((await POST(request)).status).toBe(403); expect(mocks.buy).not.toHaveBeenCalled();
  });
  it('rejects a forged owner, malformed target, stale-format version and unsafe cover before writing', async () => {
    for (const data of [{ ...body, userId: 'other' }, { ...body, target: { ...body.target, id: 'other:work' } }, { ...body, target: { ...body.target, version: 'old' } }, { ...body, input: { ...body.input, coverUrl: 'http://localhost/private' } }]) expect((await POST(req(data as typeof body))).status).toBe(400);
    expect(mocks.buy).not.toHaveBeenCalled();
  });
});
