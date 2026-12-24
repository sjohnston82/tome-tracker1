import { NextRequest } from 'next/server';
import { requireAuth } from '@/lib/auth/session';
import { successResponse, errorResponse, handleApiError } from '@/lib/api/response';
import { wishlistEdit } from '@/lib/wishlist/validation';
import { editWishlist, purchaseWishlist, removeWishlist, WishlistError } from '@/lib/wishlist/service';
import { z } from 'zod';
type Context = { params: Promise<{ id: string }> };
async function write(request: NextRequest, context: Context, action: 'edit' | 'purchase' | 'remove') {
  try {
    const session = await requireAuth(), { id } = await context.params, body = await request.json();
    if (action === 'remove') { const { version } = z.object({ version: z.number().int().nonnegative() }).parse(body); await removeWishlist(session.userId, id, version); return successResponse({ removed: true }); }
    const { version, ...input } = wishlistEdit.parse(body);
    return action === 'edit' ? successResponse({ item: await editWishlist(session.userId, id, version, input) }) : successResponse({ book: await purchaseWishlist(session.userId, id, version, input, request.headers.get('X-Undo') === 'on') });
  } catch (error) { return error instanceof WishlistError ? errorResponse('WISHLIST_CONFLICT', error.message, error.status) : handleApiError(error); }
}
export const PATCH = (request: NextRequest, context: Context) => write(request, context, 'edit');
export const POST = (request: NextRequest, context: Context) => write(request, context, 'purchase');
export const DELETE = (request: NextRequest, context: Context) => write(request, context, 'remove');
