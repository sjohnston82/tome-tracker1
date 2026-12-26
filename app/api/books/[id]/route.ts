import { libraryAction, LibraryActionError } from '@/lib/books/library-actions'
import { NextRequest } from 'next/server'
import { withAuth } from '@/lib/api/withAuth'
import { getBookById, updateBook, deleteBook } from '@/lib/books/service'
import { updateBookSchema } from '@/lib/books/validation'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'

export const GET = withAuth(async (request: NextRequest, session) => {
  try {
    const id = request.nextUrl.pathname.split('/').filter(Boolean).pop()!
    const book = await getBookById(session.userId, id)

    if (!book) {
      return errorResponse('NOT_FOUND', 'Book not found', 404)
    }

    return successResponse({ book })
  } catch (error) {
    return error instanceof LibraryActionError ? errorResponse('LIBRARY_CONFLICT', error.message, error.status) : handleApiError(error)
  }
})

export const PATCH = withAuth(async (request: NextRequest, session) => {
  try {
    const id = request.nextUrl.pathname.split('/').filter(Boolean).pop()!
    const body = await request.json()
    const input = updateBookSchema.parse(body)

    if (request.headers.get('X-Undo') === 'on' && Object.keys(input).length === 1 && input.readingStatus) {
      const existing = await getBookById(session.userId, id);
      if (!existing) return errorResponse('NOT_FOUND', 'Book not found', 404);
      const result = await libraryAction(session.userId, { action: 'patch', books: [{ id, updatedAt: existing.updatedAt.toISOString() }], changes: { readingStatus: input.readingStatus } });
      return successResponse({ book: 'books' in result ? result.books?.[0] : null, undo: 'undo' in result ? result.undo : undefined });
    }
    const result = await updateBook(session.userId, id, input)

    if (!result.success) {
      if (result.error === 'BOOK_CHANGED') return errorResponse('BOOK_CHANGED', 'This book changed elsewhere. Close and reopen the editor to review the latest details.', 409);
      if (result.error === 'NOT_FOUND') {
        return errorResponse('NOT_FOUND', 'Book not found', 404)
      }
      if (result.error === 'WORK_NOT_FOUND') {
        return errorResponse('WORK_NOT_FOUND', 'Work not found', 404)
      }
      if (result.error === 'DUPLICATE_ISBN') {
        return errorResponse('DUPLICATE_ISBN', 'ISBN already exists', 409)
      }
    }

    return successResponse({ book: result.book })
  } catch (error) {
    return error instanceof LibraryActionError ? errorResponse('LIBRARY_CONFLICT', error.message, error.status) : handleApiError(error)
  }
})

export const DELETE = withAuth(async (request: NextRequest, session) => {
  try {
    const id = request.nextUrl.pathname.split('/').filter(Boolean).pop()!
    const result = await deleteBook(session.userId, id)

    if (!result.success) {
      return errorResponse('NOT_FOUND', 'Book not found', 404)
    }

    return successResponse({ success: true })
  } catch (error) {
    return error instanceof LibraryActionError ? errorResponse('LIBRARY_CONFLICT', error.message, error.status) : handleApiError(error)
  }
})
