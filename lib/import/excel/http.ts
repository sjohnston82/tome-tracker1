import { errorResponse } from '@/lib/api/response';
export function excelGuard(request: Request) {
  if (process.env.COLLECTION_IMPORT_ENABLED !== 'true') return errorResponse('IMPORT_DISABLED', 'Collection imports are not enabled in this environment.', 403);
  const origin = request.headers.get('origin');
  const url = new URL(request.url), host = request.headers.get('host');
  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || url.protocol.slice(0, -1);
  const expected = host ? `${protocol}://${host}` : url.origin;
  if (origin && origin !== expected) return errorResponse('FORBIDDEN', 'Submit imports from Tome Tracker.', 403);
  return null;
}
export async function limitedBody(request: Request, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) throw new (await import('./model')).ExcelImportError('Import request is too large.', 413);
  const reader = request.body?.getReader(); if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > limit) { await reader.cancel(); throw new (await import('./model')).ExcelImportError('Import request is too large.', 413); } chunks.push(value); } } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
