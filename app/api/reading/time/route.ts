import { withAuth } from '@/lib/api/withAuth'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { getReadingTime, saveReadingTime } from '@/lib/reading/timer-service'
import { ReadingError } from '@/lib/reading/service'
import { z } from 'zod'
export const GET = withAuth(async (request, session) => {
  try { const id = z.string().uuid().parse(request.nextUrl.searchParams.get('sessionId')); const response = successResponse({ entries: await getReadingTime(session.userId, id) }); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return failure(error) }
})
export const POST = withAuth(async (request, session) => {
  if (hasForeignOrigin(request)) return errorResponse('ORIGIN', 'Use this site to save reading time.', 403)
  try { const text = await request.text(); if (text.length > 3000) return errorResponse('SIZE', 'This timer entry is too large.', 413); const { sessionId, input } = z.object({ sessionId: z.string().uuid(), input: z.unknown() }).strict().parse(JSON.parse(text)); const entry = await saveReadingTime(session.userId, sessionId, input); const response = successResponse({ entry }); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return failure(error) }
})
function failure(error: unknown) { return error instanceof ReadingError ? errorResponse('READING_TIME', error.message, error.status) : handleApiError(error) }
