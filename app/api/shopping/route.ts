import { z } from 'zod';
import { withAuth } from '@/lib/api/withAuth';
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response';
import { wishlistInput } from '@/lib/wishlist/validation';
import { WishlistError } from '@/lib/wishlist/service';
import { getShoppingSnapshot, purchaseShopping } from '@/lib/shopping/service';
const purchase = z.object({ target: z.object({ kind: z.enum(['work', 'wishlist']), id: z.string().uuid(), version: z.string().regex(/^[a-f0-9]{64}$/) }).strict(), input: wishlistInput }).strict();
export const GET = withAuth(async (_request, session) => {
  try { const response = successResponse(await getShoppingSnapshot(session.userId)); response.headers.set('Cache-Control', 'private, no-store'); return response; }
  catch (error) { return handleApiError(error); }
});
export const POST = withAuth(async (request, session) => {
  try {
    const origin = request.headers.get('origin');
    if (origin && origin !== `${request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || request.nextUrl.protocol.slice(0, -1)}://${request.headers.get('host') || request.nextUrl.host}`) return errorResponse('FORBIDDEN', 'Confirm purchases from this site.', 403);
    const body = purchase.parse(await request.json()); const response = successResponse({ book: await purchaseShopping(session.userId, body.target, body.input, request.headers.get('X-Undo') === 'on') }); response.headers.set('Cache-Control', 'private, no-store'); return response; }
  catch (error) { return error instanceof WishlistError ? errorResponse('SHOPPING_CONFLICT', error.message, error.status) : handleApiError(error); }
});
