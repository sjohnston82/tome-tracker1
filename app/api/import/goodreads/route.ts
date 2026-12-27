import { z } from 'zod';
import { withAuth } from '@/lib/api/withAuth';
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response';
import { excelGuard, limitedBody } from '@/lib/import/excel/http';
import { ExcelImportError } from '@/lib/import/excel/model';
import { goodreadsDraft, parseGoodreads } from '@/lib/import/goodreads/model';
import { previewGoodreads, applyGoodreads } from '@/lib/import/goodreads/service';
const input = z.discriminatedUnion('mode', [z.object({ mode: z.literal('preview'), draft: goodreadsDraft }).strict(), z.object({ mode: z.literal('apply'), token: z.string().uuid() }).strict()]);
export const POST = withAuth(async (request, session) => {
  const blocked = excelGuard(request); if (blocked) return blocked;
  try {
    let result;
    if (request.headers.get('content-type')?.includes('multipart/form-data')) {
      const bytes = await limitedBody(request, 4_100_000);
      const form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type')! } }).formData();
      const file = form.get('file');
      if (!file || typeof file === 'string') throw new ExcelImportError('Choose your Goodreads CSV export.');
      if (file.size > 4_000_000) throw new ExcelImportError('Choose a CSV smaller than 4 MB.', 413);
      result = { draft: await parseGoodreads(await file.text(), file.name) };
    } else {
      const data = input.parse(JSON.parse(new TextDecoder().decode(await limitedBody(request, 3_500_000))));
      result = data.mode === 'preview' ? await previewGoodreads(session.userId, data.draft) : await applyGoodreads(session.userId, data.token);
    }
    const response = successResponse(result); response.headers.set('Cache-Control', 'private, no-store'); return response;
  } catch (error) {
    if (error instanceof ExcelImportError) return errorResponse('GOODREADS_IMPORT', error.message, error.status);
    if (typeof error === 'object' && error !== null && 'code' in error && ['P2002', 'P2034'].includes(String(error.code))) return errorResponse('IMPORT_CONFLICT', 'Your library changed during import. Preview again before retrying.', 409);
    return handleApiError(error);
  }
});
