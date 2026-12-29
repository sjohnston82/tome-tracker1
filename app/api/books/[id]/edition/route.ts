import { withAuth } from '@/lib/api/withAuth'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { correctEdition } from '@/lib/books/edition-service'
import { ReadingError } from '@/lib/reading/service'
export const POST = withAuth(async (request, session) => {
  if (hasForeignOrigin(request)) return errorResponse('ORIGIN', 'Use this site to save edition changes.', 403)
  try {
    const length = Number(request.headers.get('content-length') || 0)
    if (length > 10000) return errorResponse('TOO_LARGE', 'Edition changes are too large.', 413)
    const text = await request.text()
    if (text.length > 10000) return errorResponse('TOO_LARGE', 'Edition changes are too large.', 413)
    const book = await correctEdition(session.userId, request.nextUrl.pathname.split('/').at(-2)!, JSON.parse(text))
    const response = successResponse({ book }); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) {
    if (error instanceof ReadingError) return errorResponse('EDITION', error.message, error.status)
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return errorResponse('DUPLICATE_ISBN', 'That ISBN is already owned. Review your copies.', 409)
    return handleApiError(error)
  }
})
