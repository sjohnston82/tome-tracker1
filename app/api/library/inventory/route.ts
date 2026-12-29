import { withAuth } from '@/lib/api/withAuth'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { getInventory, saveInventory } from '@/lib/library/inventory-service'
import { ReadingError } from '@/lib/reading/service'
export const GET = withAuth(async (_request, session) => {
  try { const response = successResponse(await getInventory(session.userId)); response.headers.set('Cache-Control', 'private, no-store'); return response } catch (error) { return handleApiError(error) }
})
export const POST = withAuth(async (request, session) => {
  if (hasForeignOrigin(request)) return errorResponse('ORIGIN', 'Use this site to check inventory.', 403)
  try {
    const text = await request.text(); if (text.length > 2000) return errorResponse('SIZE', 'This inventory action is too large.', 413)
    const response = successResponse({ state: await saveInventory(session.userId, JSON.parse(text)) }); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { if (error instanceof ReadingError) return errorResponse('INVENTORY', error.message, error.status); return handleApiError(error) }
})
