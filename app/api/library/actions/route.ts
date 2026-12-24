import { withAuth } from '@/lib/api/withAuth';
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response';
import { actionSchema, libraryAction, LibraryActionError } from '@/lib/books/library-actions';
export const POST = withAuth(async (request, session) => {
  try {
    const origin = request.headers.get('origin');
    const url = new URL(request.url);
    const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || url.protocol.slice(0, -1);
    const expected = `${protocol}://${request.headers.get('host') || url.host}`;
    if (origin && origin !== expected) return errorResponse('FORBIDDEN', 'Use the application to change your library.', 403);
    if (Number(request.headers.get('content-length') || 0) > 100_000) return errorResponse('TOO_LARGE', 'Too many changes.', 413);
    const reader = request.body?.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    if (reader) try {
      while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 100_000) { await reader.cancel(); return errorResponse('TOO_LARGE', 'Too many changes.', 413); } chunks.push(part.value); }
    } finally { reader.releaseLock(); }
    let body: unknown;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return errorResponse('INVALID_INPUT', 'Send a valid library action.', 400); }
    const input = actionSchema.parse(body);
    const response = successResponse(await libraryAction(session.userId, input)); response.headers.set('Cache-Control', 'private, no-store'); return response;
  } catch (error) { return error instanceof LibraryActionError ? errorResponse('LIBRARY_CONFLICT', error.message, error.status) : handleApiError(error); }
});
