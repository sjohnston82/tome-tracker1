import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { hasForeignOrigin } from '@/lib/api/same-origin'
import { ReadingError } from '@/lib/reading/service'
import { getJournal, saveJournal } from '@/lib/reading/journal-service'
import { journalInput, journalQuery, journalMarkdown, type JournalNote } from '@/lib/reading/journal'
import { NextResponse } from 'next/server'
export const GET = withAuth(async (request, session) => {
  try {
    const params = request.nextUrl.searchParams
    const query = journalQuery.parse({ q: params.get('q') ?? '', bookId: params.get('bookId'), kind: params.get('kind') ?? 'all', cursor: params.get('cursor') })
    const exporting = params.get('format') === 'markdown', result = await getJournal(session.userId, query, exporting)
    const response = exporting ? new NextResponse(journalMarkdown(JSON.parse(JSON.stringify(result.entries)) as JournalNote[]), { headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="tome-tracker-journal.md"', 'X-Content-Type-Options': 'nosniff' } }) : successResponse(result)
    response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return error instanceof ReadingError ? errorResponse('JOURNAL_ERROR', error.message, error.status) : handleApiError(error) }
})
export const POST = withAuth(async (request, session) => {
  try {
    if (hasForeignOrigin(request)) return errorResponse('FORBIDDEN', 'Save notes from Tome Tracker.', 403)
    const text = await request.text(); if (text.length > 65000) return errorResponse('TOO_LARGE', 'Journal request is too large.', 413)
    const result = await saveJournal(session.userId, journalInput.parse(JSON.parse(text)))
    const { userId: _user, ...entry } = result
    const response = successResponse({ entry }); response.headers.set('Cache-Control', 'private, no-store'); return response
  } catch (error) { return error instanceof ReadingError ? errorResponse('JOURNAL_ERROR', error.message, error.status) : handleApiError(error) }
})
