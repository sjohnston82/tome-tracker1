import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { ReadingError } from '@/lib/reading/service'
import { getGoals, saveGoals } from '@/lib/reading/goal-service'
import { goalInput } from '@/lib/reading/goals'
export const GET = withAuth(async (request, session) => {
  try { const year = goalInput.shape.year.parse(Number(request.nextUrl.searchParams.get('year'))); const response = successResponse(await getGoals(session.userId, year)); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return handleApiError(error) }
})
export const POST = withAuth(async (request, session) => {
  try {
    if (hasForeignOrigin(request)) return errorResponse('FORBIDDEN', 'Save goals from Tome Tracker.', 403)
    const text = await request.text(); if (text.length > 2000) return errorResponse('TOO_LARGE', 'Goal request is too large.', 413)
    const response = successResponse(await saveGoals(session.userId, goalInput.parse(JSON.parse(text)))); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return error instanceof ReadingError ? errorResponse('GOAL_ERROR', error.message, error.status) : handleApiError(error) }
})
