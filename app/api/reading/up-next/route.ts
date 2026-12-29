import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { getUpNext, saveUpNext } from '@/lib/reading/up-next-service'
import { upNextInput } from '@/lib/reading/up-next'
import { ReadingError } from '@/lib/reading/service'
import { hasForeignOrigin } from '@/lib/api/same-origin'
export const GET = withAuth(async (_request, session) => {
  try { const response = successResponse(await getUpNext(session.userId)); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return handleApiError(error) }
})
export const POST = withAuth(async (request, session) => {
  try {
    if (hasForeignOrigin(request)) return errorResponse('FORBIDDEN', 'Save your queue from Tome Tracker.', 403)
    const text = await request.text()
    if (text.length > 2000) return errorResponse('TOO_LARGE', 'Queue request is too large.', 413)
    const response = successResponse(await saveUpNext(session.userId, upNextInput.parse(JSON.parse(text)))); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return error instanceof ReadingError ? errorResponse('QUEUE_ERROR', error.message, error.status) : handleApiError(error) }
})
