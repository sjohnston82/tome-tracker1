import { withAuth } from '@/lib/api/withAuth'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { createReadingItem, getReadingItems } from '@/lib/reading/item-service'
import { ReadingError } from '@/lib/reading/service'
export const GET = withAuth(async (_request, session) => {
  try { const response = successResponse({ items: await getReadingItems(session.userId) }); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return handleApiError(error) }
})
export const POST = withAuth(async (request, session) => {
  if (hasForeignOrigin(request)) return errorResponse('ORIGIN', 'Use this site to add a reading record.', 403)
  try { const text = await request.text(); if (text.length > 10000) return errorResponse('SIZE', 'This reading record is too large.', 413); const response = successResponse(await createReadingItem(session.userId, JSON.parse(text))); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return error instanceof ReadingError ? errorResponse('READING_ITEM', error.message, error.status) : handleApiError(error) }
})
