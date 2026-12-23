import { prisma } from '@/lib/db';
import { EXCEL_STAGE } from '@/lib/import/excel/service';
import { z } from 'zod';
import { withAuth } from '@/lib/api/withAuth';
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response';
import { ExcelImportError, draftSchema } from '@/lib/import/excel/model';
import { previewExcelImport, applyExcelImport } from '@/lib/import/excel/service';
import { excelGuard, limitedBody } from '@/lib/import/excel/http';
const input = z.discriminatedUnion('mode', [z.object({ mode: z.literal('preview'), draft: draftSchema }).strict(), z.object({ mode: z.literal('apply'), token: z.string().uuid() }).strict()]);
export const POST = withAuth(async (request, session) => {
  const blocked = excelGuard(request); if (blocked) return blocked;
  try {
    const data = input.parse(JSON.parse(new TextDecoder().decode(await limitedBody(request, 3_500_000))));
    const result = data.mode === 'preview' ? await previewExcelImport(session.userId, data.draft) : await applyExcelImport(session.userId, data.token);
    const response = successResponse(result); response.headers.set('Cache-Control', 'private, no-store'); return response;
  } catch (error) { if (error instanceof ExcelImportError) return errorResponse('EXCEL_IMPORT', error.message, error.status); if (typeof error === 'object' && error !== null && 'code' in error && ['P2034', 'P2002'].includes(String(error.code))) return errorResponse('IMPORT_CONFLICT', 'Your library changed during import. Preview again before retrying.', 409); return handleApiError(error); }
});

export const GET = withAuth(async (_request, session) => {
  try {
    const saved = await prisma.collectionImport.findUnique({ where: { userId_dataset: { userId: session.userId, dataset: EXCEL_STAGE } }, select: { manifest: true, report: true } });
    const response = successResponse({ userId: session.userId, saved: saved ? { draft: saved.manifest, report: saved.report } : null }); response.headers.set('Cache-Control', 'private, no-store'); return response;
  } catch (error) { return handleApiError(error); }
});
