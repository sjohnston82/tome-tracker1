import { Resend } from 'resend';
import { createHash } from 'node:crypto';
import { getPasswordResetEmailConfig } from '@/lib/email/config';
import type { FeedbackInput } from './validation';
const recipient = 'mossy82nd@gmail.com';
export async function sendFeedback(input: FeedbackInput, user: { userId: string; email: string }) {
  const config = getPasswordResetEmailConfig();
  if (!config) return false;
  try {
    const { data, error } = await new Resend(config.apiKey).emails.send({
      from: `Tome Tracker <${config.from}>`, to: recipient,
      subject: input.kind === 'bug' ? 'Tome Tracker: bug report' : 'Tome Tracker: feedback',
      text: `${input.kind === 'bug' ? 'Bug report' : 'Feedback'}\n\n${input.message}\n\n${input.includeEmail ? `Reply to: ${user.email}` : 'The sender did not include a reply email.'}`,
      ...(input.includeEmail ? { replyTo: user.email } : {}),
    }, { idempotencyKey: `feedback:${createHash('sha256').update(`${user.userId}:${input.requestId}`).digest('hex')}` });
    return !error && !!data?.id;
  } catch { return false; }
}
