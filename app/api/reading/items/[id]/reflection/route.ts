import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { ReadingError } from '@/lib/reading/service'
import { getReflection, saveReflection } from '@/lib/reading/reflection-service'
import { reflectionInput } from '@/lib/reading/reflections'
const handler = (write: boolean) => withAuth(async (request, session) => {
  try {
    const id = request.nextUrl.pathname.split('/').at(-2)!
    if (write && hasForeignOrigin(request)) return errorResponse('FORBIDDEN', 'Save reflections from Tome Tracker.', 403)
    const text = write ? await request.text() : ''
    if (text.length > 25000) return errorResponse('TOO_LARGE', 'This reflection is too long.', 413)
    const result = write ? await saveReflection(session.userId, id, reflectionInput.parse(JSON.parse(text)), 'item') : await getReflection(session.userId, id, 'item')
    const response = successResponse(result); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return error instanceof ReadingError ? errorResponse('REFLECTION_ERROR', error.message, error.status) : handleApiError(error) }
})
export const GET = handler(false)
export const POST = handler(true)
