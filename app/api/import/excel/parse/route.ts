import { withAuth } from '@/lib/api/withAuth';
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response';
import { ExcelImportError } from '@/lib/import/excel/model';
import { readExcelUpload } from '@/lib/import/excel/reader';
import { excelGuard, limitedBody } from '@/lib/import/excel/http';
export const POST = withAuth(async request => {
  const blocked = excelGuard(request); if (blocked) return blocked;
  try {
    const bytes = await limitedBody(request, 4_100_000);
    const form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('content-type') ?? '' } }).formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return errorResponse('VALIDATION_ERROR', 'Choose an Excel workbook.', 400);
    const response = successResponse(await readExcelUpload(new Uint8Array(await file.arrayBuffer()), file.name)); response.headers.set('Cache-Control', 'private, no-store'); return response;
  } catch (error) { if (error instanceof ExcelImportError) return errorResponse('EXCEL_IMPORT', error.message, error.status); if (error instanceof TypeError) return errorResponse('VALIDATION_ERROR', 'Upload an .xlsx workbook using the file picker.', 400); return handleApiError(error); }
});
