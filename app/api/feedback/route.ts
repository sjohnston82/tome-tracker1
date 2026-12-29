import { withAuth } from '@/lib/api/withAuth';
import { checkRateLimit, errorResponse, successResponse } from '@/lib/api/response';
import { feedbackInput } from '@/lib/feedback/validation';
import { sendFeedback } from '@/lib/feedback/service';
export const POST = withAuth(async (request, session) => {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return errorResponse('FORBIDDEN', 'Send feedback from Tome Tracker.', 403);
  if (!checkRateLimit(`feedback:${session.userId}`, 5, 60 * 60 * 1000).allowed) return errorResponse('RATE_LIMITED', 'Too many feedback attempts. Please try again in an hour.', 429);
  try {
    const reader = request.body?.getReader();
    if (!reader) return errorResponse('INVALID_FEEDBACK', 'Enter your message.', 400);
    let size = 0, text = ''; const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > 20000) { await reader.cancel(); return errorResponse('TOO_LARGE', 'Keep your message under 4,000 characters.', 413); }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    const parsed = feedbackInput.safeParse(JSON.parse(text));
    if (!parsed.success) return errorResponse('INVALID_FEEDBACK', 'Choose a category and enter a message of 10–4,000 characters.', 400);
    if (!await sendFeedback(parsed.data, session)) return errorResponse('EMAIL_UNAVAILABLE', 'Your message could not be sent. Your draft is still here; please try again later.', 503);
    const response = successResponse({ sent: true }); response.headers.set('Cache-Control', 'private, no-store'); return response;
  } catch { return errorResponse('INVALID_FEEDBACK', 'Your message could not be processed. Please try again.', 400); }
});
