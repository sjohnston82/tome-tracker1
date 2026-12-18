// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ findUser: vi.fn(), createUser: vi.fn(), transaction: vi.fn(), hash: vi.fn(), verify: vi.fn(), session: vi.fn(), auth: vi.fn() }));
vi.mock('@/lib/db', () => ({ prisma: { user: { findUnique: mocks.findUser, create: mocks.createUser }, $transaction: mocks.transaction } }));
vi.mock('@/lib/auth/password', () => ({ hashPassword: mocks.hash, verifyPassword: mocks.verify }));
vi.mock('@/lib/auth/session', () => ({ requireAuth: mocks.auth, createSession: mocks.session }));
vi.mock('@/lib/api/response', async original => ({ ...await original<typeof import('@/lib/api/response')>(), checkRateLimit: () => ({ allowed: true }) }));
import { POST as register } from '@/app/api/auth/register/route';
import { POST as reset } from '@/app/api/auth/password-reset/confirm/route';
import { PATCH as security } from '@/app/api/account/security/route';
const user = { id: 'reader', email: 'reader@example.test', role: 'USER', passwordHash: 'old-hash' };
const paths = ['register', 'reset', 'settings'] as const;
const invoke = (flow: typeof paths[number], password: string) => {
  const body = flow === 'register' ? { email: user.email, password } : flow === 'reset' ? { token: 'one-time-token', password } : { currentPassword: 'ExistingPassword!', newPassword: password };
  const request = new NextRequest(`http://localhost/api/${flow}`, { method: flow === 'settings' ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return (flow === 'register' ? register : flow === 'reset' ? reset : security)(request);
};
beforeEach(() => {
  vi.resetAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.auth.mockResolvedValue({ userId: user.id }); mocks.findUser.mockImplementation(async ({ where }) => where.id ? user : null);
  mocks.createUser.mockResolvedValue(user); mocks.hash.mockResolvedValue('new-hash'); mocks.verify.mockResolvedValue(true);
  mocks.transaction.mockImplementation(async callback => callback({ user: { update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) }, passwordResetToken: { findUnique: vi.fn().mockResolvedValue({ id: 'token', userId: user.id }), deleteMany: vi.fn().mockResolvedValue({ count: 1 }) } }));
});
afterEach(() => vi.restoreAllMocks());
describe.each(paths)('%s password policy', flow => {
  it('accepts eight characters with a symbol and no number', async () => {
    const result = await invoke(flow, 'Abcdefg!');
    expect(result.status).toBe(flow === 'register' ? 201 : 200);
    expect(mocks.hash).toHaveBeenCalledWith('Abcdefg!');
  });
  it.each(['Abcdef!', 'abcdefgh', 'Abcdefg '])('rejects an invalid password before hashing or writing: %s', async password => {
    expect((await invoke(flow, password)).status).toBe(400);
    expect(mocks.hash).not.toHaveBeenCalled(); expect(mocks.transaction).not.toHaveBeenCalled(); expect(mocks.createUser).not.toHaveBeenCalled();
  });
});
