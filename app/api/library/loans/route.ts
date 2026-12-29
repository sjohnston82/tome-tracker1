import { withAuth } from '@/lib/api/withAuth'
import { prisma } from '@/lib/db'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
export const GET = withAuth(async (request, session) => {
  try {
    const bookId = request.nextUrl.searchParams.get('bookId')
    if (bookId && !await prisma.book.findFirst({ where: { id: bookId, userId: session.userId }, select: { id: true } })) return errorResponse('NOT_FOUND', 'Book not found.', 404)
    const [current, history] = await Promise.all([
      prisma.book.findMany({ where: { userId: session.userId, ...(bookId ? { id: bookId } : {}), loanedTo: { not: null } }, include: { author: { select: { name: true } } }, orderBy: [{ loanDueOn: 'asc' }, { title: 'asc' }] }),
      prisma.loan.findMany({ where: { userId: session.userId, ...(bookId ? { bookKey: bookId } : {}) }, orderBy: { recordedAt: 'desc' }, take: 2000 }),
    ])
    const response = successResponse({ current: current.map(book => ({ id: book.id, updatedAt: book.updatedAt, title: book.title, author: book.author.name, borrower: book.loanedTo, loanedOn: book.loanedAt?.toISOString().slice(0, 10) ?? null, dueOn: book.loanDueOn })), history }); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return handleApiError(error) }
})
