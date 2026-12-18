// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const cookies = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => cookies }));
import { prisma } from '@/lib/db';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as login } from '@/app/api/auth/login/route';
import { getSession } from '@/lib/auth/session';
if (process.env.RUN_DATABASE_TESTS !== 'true' || !process.env.DATABASE_URL || !['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw new Error('Registration tests require an explicitly enabled disposable localhost database');
vi.stubEnv('JWT_SECRET', 'disposable-registration-verification-secret');
const emails: string[] = [];
let email: string;
const password = 'Abcdefg!';
const request = (path: string, inputPassword = password) => new NextRequest(`http://localhost/api/auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: inputPassword }) });
beforeEach(() => {
  email = `registration-${crypto.randomUUID()}@example.test`; emails.push(email);
  cookies.get.mockReset(); cookies.set.mockReset();
});
afterAll(async () => { await prisma.user.deleteMany({ where: { email: { in: emails } } }); await prisma.$disconnect(); vi.unstubAllEnvs(); });
describe('persisted signup outcomes', () => {
  it('preserves one account after cookie failure and allows a later authenticated login', async () => {
    cookies.set.mockImplementationOnce(() => { throw new Error('Cookie unavailable'); });
    const created = await register(request('register'));
    expect(created.status).toBe(201);
    const body = await created.json(); expect(body.authenticated).toBe(false);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect((await register(request('register'))).status).toBe(409);
    expect((await login(request('login', 'WrongPassword!'))).status).toBe(401);
    const authenticated = await login(request('login'));
    expect(authenticated.status).toBe(200);
    const lastCookie = cookies.set.mock.calls.at(-1)!;
    expect(lastCookie[0]).toBe('session');
    cookies.get.mockReturnValue({ value: lastCookie[1] });
    expect((await getSession())?.userId).toBe(body.user.id);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });
  it('creates exactly one account during concurrent submissions and reports a useful duplicate', async () => {
    const responses = await Promise.all([register(request('register')), register(request('register'))]);
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    const duplicate = responses.find(response => response.status === 409)!;
    expect((await duplicate.json()).error_code).toBe('EMAIL_EXISTS');
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect(cookies.set).toHaveBeenCalledOnce();
  });
});
