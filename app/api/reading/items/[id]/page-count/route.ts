import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError, checkRateLimit } from '@/lib/api/response'
import { getReadingItem } from '@/lib/reading/item-service'
import { lookupPageCounts } from '@/lib/metadata/page-counts'
import { isValidIsbn10, isValidIsbn13 } from '@/lib/books/isbn'
import { z } from 'zod'
export const maxDuration = 60
export const GET = withAuth(async (request, session) => {
  try {
    const item = await getReadingItem(session.userId, request.nextUrl.pathname.split('/').at(-2)!)
    if (!item) return errorResponse('NOT_FOUND', 'Reading record not found.', 404)
    if (item.format === 'AUDIO') return successResponse({ suggested: null, options: [], warnings: [], message: 'Enter the duration of your audiobook in whole minutes.' })
    if (!checkRateLimit(`page-count:${session.userId}`, 12, 60000).allowed) return errorResponse('RATE_LIMITED', 'Please wait before looking up more editions.', 429)
    const query = request.nextUrl.searchParams, isbn = query.has('isbn') ? (query.get('isbn') ?? '').replace(/[-\s]/g, '').toUpperCase() : item.isbn13
    if (isbn && !isValidIsbn10(isbn) && !isValidIsbn13(isbn)) return errorResponse('ISBN', 'Enter a valid ISBN or leave it blank.', 400)
    const offset = z.coerce.number().int().min(0).max(270).parse(query.get('offset') ?? 0)
    return successResponse(await lookupPageCounts(item.work.title, item.work.authorName, isbn || null, query.get('editions') === 'all', offset))
  } catch (error) { return handleApiError(error) }
})
