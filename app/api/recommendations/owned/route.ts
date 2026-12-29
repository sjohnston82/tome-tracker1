import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { ReadingError } from '@/lib/reading/service'
import { getOwnedRecommendations, saveOwnedFeedback } from '@/lib/recommendations/owned-service'
import { ownedFeedbackInput, ownedFilters } from '@/lib/recommendations/owned'
export const GET = withAuth(async (request, session) => {
  try {
    const params = request.nextUrl.searchParams
    const filters = ownedFilters.parse({ genre: params.get('genre') ?? '', maxPages: params.has('maxPages') ? Number(params.get('maxPages')) : null, includeUnknownLength: params.get('includeUnknownLength') !== 'false', includeLoaned: params.get('includeLoaned') === 'true' })
    const response = successResponse(await getOwnedRecommendations(session.userId, filters)); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return handleApiError(error) }
})
export const POST = withAuth(async (request, session) => {
  try {
    if (hasForeignOrigin(request)) return errorResponse('FORBIDDEN', 'Change suggestions from Tome Tracker.', 403)
    const text = await request.text(); if (text.length > 2000) return errorResponse('TOO_LARGE', 'Feedback request is too large.', 413)
    const response = successResponse(await saveOwnedFeedback(session.userId, ownedFeedbackInput.parse(JSON.parse(text)))); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return error instanceof ReadingError ? errorResponse('FEEDBACK_ERROR', error.message, error.status) : handleApiError(error) }
})
