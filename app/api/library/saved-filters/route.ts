import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { ReadingError } from '@/lib/reading/service'
import { getSavedFilters, changeSavedFilters } from '@/lib/library/saved-filter-service'
import { savedFiltersInput } from '@/lib/library/saved-filters'
export const GET = withAuth(async (_request, session) => {
  try { const response = successResponse(await getSavedFilters(session.userId)); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return handleApiError(error) }
})
export const POST = withAuth(async (request, session) => {
  try {
    if (hasForeignOrigin(request)) return errorResponse('FORBIDDEN', 'Save views from Tome Tracker.', 403)
    const text = await request.text(); if (text.length > 5000) return errorResponse('TOO_LARGE', 'Saved view request is too large.', 413)
    const response = successResponse(await changeSavedFilters(session.userId, savedFiltersInput.parse(JSON.parse(text)))); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return error instanceof ReadingError ? errorResponse('SAVED_VIEW_ERROR', error.message, error.status) : handleApiError(error) }
})
