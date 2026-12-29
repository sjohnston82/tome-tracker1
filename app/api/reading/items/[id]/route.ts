import { z } from 'zod'
import { withAuth } from '@/lib/api/withAuth'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { getReadingItem, setItemPlan } from '@/lib/reading/item-service'
import { ReadingError } from '@/lib/reading/service'
const id = (request: Request) => new URL(request.url).pathname.split('/').at(-1)!
export const GET = withAuth(async (request, session) => {
  try { const item = await getReadingItem(session.userId, id(request)); if (!item) return errorResponse('NOT_FOUND', 'Reading record not found.', 404); const response = successResponse({ item }); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return handleApiError(error) }
})
export const PATCH = withAuth(async (request, session) => {
  if (hasForeignOrigin(request)) return errorResponse('ORIGIN', 'Use this site to plan a read.', 403)
  try { const text = await request.text(); if (text.length > 1000) return errorResponse('SIZE', 'This action is too large.', 413); const input = z.object({ version: z.number().int().nonnegative(), readingStatus: z.enum(['UNREAD', 'READING']) }).strict().parse(JSON.parse(text)); return successResponse({ item: await setItemPlan(session.userId, id(request), input.version, input.readingStatus) }) } catch (error) { return error instanceof ReadingError ? errorResponse('READING_ITEM', error.message, error.status) : handleApiError(error) }
})
