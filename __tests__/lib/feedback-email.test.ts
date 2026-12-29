// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const send = vi.hoisted(() => vi.fn());
vi.mock('resend', () => ({ Resend: class { emails = { send }; } }));
import { sendFeedback } from '@/lib/feedback/service';
const input = { kind: 'bug' as const, message: '<script>hello</script>', includeEmail: false, requestId: '12345678-1234-4234-8234-123456789012' };
const user = { userId: 'owner', email: 'reader@example.test' };
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('RESEND_API_KEY', 'fake-key'); vi.stubEnv('RESEND_FROM_EMAIL', 'app@books.example'); vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://books.example'); send.mockResolvedValue({ data: { id: 'mail-id' }, error: null }); });
afterEach(() => vi.unstubAllEnvs());
describe('feedback email delivery', () => {
  it('always uses the fixed recipient and plain text without attaching account or library data', async () => {
    expect(await sendFeedback(input, user)).toBe(true);
    const [mail, options] = send.mock.calls[0]; expect(mail.to).toBe('mossy82nd@gmail.com'); expect(mail.html).toBeUndefined(); expect(mail.replyTo).toBeUndefined(); expect(mail.text).not.toContain(user.email); expect(options.idempotencyKey).toBeDefined();
  });
  it('uses the verified account email as reply-to only when requested, with stable retry identity', async () => {
    await sendFeedback({ ...input, includeEmail: true }, user); await sendFeedback({ ...input, includeEmail: true }, user);
    expect(send.mock.calls[0][0].replyTo).toBe(user.email); expect(send.mock.calls[0][1]).toEqual(send.mock.calls[1][1]);
  });
  it('handles missing settings, rejection and thrown provider errors without reporting success', async () => {
    send.mockResolvedValueOnce({ error: { message: 'rejected' }, data: null }); expect(await sendFeedback(input, user)).toBe(false);
    send.mockRejectedValueOnce(new Error('provider failure')); expect(await sendFeedback(input, user)).toBe(false);
    vi.stubEnv('RESEND_API_KEY', ''); send.mockClear(); expect(await sendFeedback(input, user)).toBe(false); expect(send).not.toHaveBeenCalled();
  });
});
