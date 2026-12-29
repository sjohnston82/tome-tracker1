// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ session: vi.fn(), send: vi.fn(), limit: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getSession: mocks.session }));
vi.mock('@/lib/feedback/service', () => ({ sendFeedback: mocks.send }));
vi.mock('@/lib/api/response', async original => ({ ...await original<typeof import('@/lib/api/response')>(), checkRateLimit: mocks.limit }));
import { POST } from '@/app/api/feedback/route';
const input = { kind: 'bug', message: 'The cover does not load.', includeEmail: false, requestId: '12345678-1234-4234-8234-123456789012' };
const request = (body: unknown, origin = 'https://books.example') => new NextRequest('https://books.example/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json', origin }, body: JSON.stringify(body) });
beforeEach(() => { vi.clearAllMocks(); mocks.session.mockResolvedValue({ userId: 'owner', email: 'reader@example.test' }); mocks.send.mockResolvedValue(true); mocks.limit.mockReturnValue({ allowed: true }); });
describe('feedback endpoint', () => {
  it('requires a signed-in user and rejects cross-origin submissions', async () => {
    mocks.session.mockResolvedValueOnce(null); expect((await POST(request(input))).status).toBe(401);
    expect((await POST(request(input, 'https://other.example'))).status).toBe(403); expect(mocks.send).not.toHaveBeenCalled();
  });
  it('uses the session identity and never accepts a recipient or supplied reply address', async () => {
    expect((await POST(request({ ...input, to: 'attacker@example.test' }))).status).toBe(400);
    expect((await POST(request({ ...input, email: 'attacker@example.test' }))).status).toBe(400);
    const response = await POST(request(input)); expect(await response.json()).toEqual({ sent: true });
    expect(response.headers.get('cache-control')).toContain('no-store'); expect(mocks.send).toHaveBeenCalledWith(input, expect.objectContaining({ email: 'reader@example.test' }));
  });
  it('rejects oversized, malformed, short, and throttled reports without sending', async () => {
    expect((await POST(request({ ...input, message: 'x'.repeat(21000) }))).status).toBe(413);
    expect((await POST(request({ ...input, message: 'short' }))).status).toBe(400);
    expect((await POST(new NextRequest('https://books.example/api/feedback', { method: 'POST', body: '{' }))).status).toBe(400);
    mocks.limit.mockReturnValue({ allowed: false }); expect((await POST(request(input))).status).toBe(429); expect(mocks.send).not.toHaveBeenCalled();
  });
  it('does not confirm delivery when the provider rejects a message', async () => {
    mocks.send.mockResolvedValue(false); expect((await POST(request(input))).status).toBe(503);
  });
});
