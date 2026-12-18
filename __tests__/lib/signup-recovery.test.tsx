import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
import { useAuth } from '@/lib/hooks/useAuth';
import RegisterPage from '@/app/(auth)/register/page';
import LoginPage from '@/app/(auth)/login/page';
const email = 'reader@example.test', password = 'Abcdefg!';
const user = { id: 'reader', email };
const response = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
beforeEach(() => { vi.resetAllMocks(); window.history.replaceState({}, '', '/'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const signup = async (hook: { current: ReturnType<typeof useAuth> }) => { let accepted: boolean | undefined; await act(async () => { accepted = await hook.current.register(email, password); }); return accepted; };
describe('signup recovery', () => {
  it('completes a confirmed signup normally', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ user, authenticated: true }, 201)); vi.stubGlobal('fetch', fetcher);
    const { result } = renderHook(useAuth);
    expect(await signup(result)).toBe(true); expect(result.current.error).toBeNull(); expect(router.push).toHaveBeenCalledWith('/library'); expect(fetcher).toHaveBeenCalledOnce();
  });
  it('reports creation separately from automatic sign-in and directs users to login', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ user, authenticated: false }, 201)));
    const { result } = renderHook(useAuth);
    expect(await signup(result)).toBe(true); expect(result.current.error).toBeNull(); expect(router.push).toHaveBeenCalledWith('/login?registered=1');
  });
  it.each(['network', 'invalid-json', 'server-error', 'duplicate'])('recovers %s by verifying the same credentials, without creating another account', async failure => {
    const fetcher = vi.fn();
    if (failure === 'network') fetcher.mockRejectedValueOnce(new TypeError('Response lost'));
    else if (failure === 'invalid-json') fetcher.mockResolvedValueOnce({ ok: true, status: 201, json: async () => { throw new SyntaxError('Interrupted JSON'); } });
    else fetcher.mockResolvedValueOnce(response({ error_code: failure === 'duplicate' ? 'EMAIL_EXISTS' : 'INTERNAL_ERROR' }, failure === 'duplicate' ? 409 : 500));
    fetcher.mockResolvedValueOnce(response({ user })); vi.stubGlobal('fetch', fetcher);
    const { result } = renderHook(useAuth);
    expect(await signup(result)).toBe(true); expect(result.current.error).toBeNull(); expect(router.push).toHaveBeenCalledWith('/library');
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/auth/register', '/api/auth/login']);
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ email, password });
  });
  it('does not authenticate an existing email unless the submitted password is valid', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ error_code: 'EMAIL_EXISTS' }, 409)).mockResolvedValueOnce(response({ message: 'Invalid email or password' }, 401));
    vi.stubGlobal('fetch', fetcher); const { result } = renderHook(useAuth);
    expect(await signup(result)).toBe(false); expect(router.push).not.toHaveBeenCalled(); expect(result.current.error).toMatch(/already exists. Sign in or reset/);
  });
  it('explains an unconfirmed outcome honestly if both requests fail', async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError('Offline')); vi.stubGlobal('fetch', fetcher);
    const { result } = renderHook(useAuth);
    expect(await signup(result)).toBe(false); expect(result.current.error).toMatch(/may already have been created/); expect(router.push).not.toHaveBeenCalled(); expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('does not attempt recovery for a rejected validation request', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ message: 'Invalid request data' }, 400)); vi.stubGlobal('fetch', fetcher);
    const { result } = renderHook(useAuth);
    expect(await signup(result)).toBe(false); expect(result.current.error).toBe('Invalid request data'); expect(fetcher).toHaveBeenCalledOnce();
  });
  it.each(['push', 'refresh'] as const)('keeps success and provides a real continuation link when router.%s fails', async operation => {
    router[operation].mockImplementation(() => { throw new Error('Navigation unavailable'); });
    const fetcher = vi.fn().mockResolvedValue(response({ user }, 201)); vi.stubGlobal('fetch', fetcher);
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: password } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form')!);
    const link = await screen.findByRole('link', { name: 'Continue', exact: true });
    expect(link.getAttribute('href')).toBe('/library'); expect(screen.getByRole('status').textContent).toMatch(/account was created/);
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe(''); expect(fetcher).toHaveBeenCalledOnce(); expect(screen.queryByText('Network error')).toBeNull();
  });
  it('suppresses simultaneous signup submissions until the first resolves', async () => {
    let finish!: (value: ReturnType<typeof response>) => void;
    const fetcher = vi.fn().mockImplementation(() => new Promise(resolve => { finish = resolve; })); vi.stubGlobal('fetch', fetcher);
    const { result } = renderHook(useAuth);
    let pending!: Promise<boolean>;
    await act(async () => { pending = result.current.register(email, password); expect(await result.current.register(email, password)).toBe(false); });
    expect(fetcher).toHaveBeenCalledOnce();
    await act(async () => { finish(response({ user }, 201)); expect(await pending).toBe(true); });
  });
});
describe('sign-in after signup', () => {
  it('explains that a newly created account is ready to sign in', async () => {
    window.history.replaceState({}, '', '/login?registered=1'); render(<LoginPage />);
    expect((await screen.findByRole('status')).textContent).toMatch(/Your account was created/);
  });
  it('does not turn a successful sign-in into an error if navigation fails', async () => {
    router.push.mockImplementation(() => { throw new Error('Navigation failed'); }); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ user })));
    const { result } = renderHook(useAuth); let accepted;
    await act(async () => { accepted = await result.current.login(email, password); });
    expect(accepted).toBe(true); expect(result.current.error).toBeNull(); expect(result.current.continuation?.href).toBe('/library');
  });
  it.each(['https://outside.example', '//outside.example', '/\\outside.example'])('keeps unsafe return URLs on this site: %s', async redirect => {
    window.history.replaceState({}, '', '/login?redirect=' + encodeURIComponent(redirect));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ user }))); const { result } = renderHook(useAuth);
    await act(async () => { await result.current.login(email, password); });
    expect(router.push).toHaveBeenCalledWith('/library');
  });
});
