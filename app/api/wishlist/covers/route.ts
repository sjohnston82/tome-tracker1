import { withAuth } from '@/lib/api/withAuth';
import { successResponse, errorResponse, handleApiError, checkRateLimit } from '@/lib/api/response';
import { searchCoverOptions } from '@/lib/metadata/cover-options';
import { z } from 'zod';
export const GET = withAuth(async (request, session) => {
  try {
    if (!checkRateLimit(`wishlist-covers:${session.userId}`, 10, 60000).allowed) return errorResponse('RATE_LIMITED', 'Too many cover searches. Try again shortly.', 429);
    const input = z.object({ title: z.string().trim().min(1).max(500), author: z.string().trim().max(500), isbn: z.string().max(32).optional() }).parse(Object.fromEntries(request.nextUrl.searchParams));
    return successResponse(await searchCoverOptions(input.title, input.author, input.isbn));
  } catch (error) { return handleApiError(error); }
});
