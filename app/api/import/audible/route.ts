import { z } from 'zod'
import { withAuth } from '@/lib/api/withAuth'
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response'
import { excelGuard, limitedBody } from '@/lib/import/excel/http'
import { ExcelImportError } from '@/lib/import/excel/model'
import { ReadingError } from '@/lib/reading/service'
import { audibleDraft, parseAudible } from '@/lib/import/audible/model'
import { previewAudible, applyAudible, getAudibleSource } from '@/lib/import/audible/service'
const input = z.discriminatedUnion('mode', [z.object({ mode: z.literal('preview'), draft: audibleDraft }).strict(), z.object({ mode: z.literal('apply'), token: z.string().uuid() }).strict()])
const privateResponse = (data: unknown) => { const response = successResponse(data); response.headers.set('Cache-Control', 'private, no-store'); return response }
function failure(error: unknown) {
  if (error instanceof ExcelImportError || error instanceof ReadingError) return errorResponse('AUDIBLE_IMPORT', error.message, error.status)
  if (error && typeof error === 'object' && 'code' in error && ['P2002','P2034'].includes(String(error.code))) return errorResponse('IMPORT_CONFLICT', 'Your reading records changed during import. Preview again before retrying.', 409)
  return handleApiError(error)
}
export const GET = withAuth(async (request, session) => { try { return privateResponse(await getAudibleSource(session.userId, request.nextUrl.searchParams.get('dataset') ?? undefined)) } catch (error) { return failure(error) } })
export const POST = withAuth(async (request, session) => {
  const blocked = excelGuard(request); if (blocked) return blocked
  try {
    if (request.headers.get('content-type')?.includes('multipart/form-data')) {
      const bytes = await limitedBody(request, 4100000), form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type')! } }).formData(), file = form.get('file')
      if (!file || typeof file === 'string') throw new ExcelImportError('Choose your Audible Raw data CSV export.')
      return privateResponse({ draft: await parseAudible(await file.text(), file.name) })
    }
    const body = input.parse(JSON.parse(new TextDecoder().decode(await limitedBody(request, 8000000))))
    return privateResponse(body.mode === 'preview' ? await previewAudible(session.userId, body.draft) : await applyAudible(session.userId, body.token))
  } catch (error) { return failure(error) }
})
