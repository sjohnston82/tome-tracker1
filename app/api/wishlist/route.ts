import { withAuth } from '@/lib/api/withAuth';
import { successResponse, handleApiError } from '@/lib/api/response';
import { listWishlist, saveWishlist } from '@/lib/wishlist/service';
import { wishlistInput } from '@/lib/wishlist/validation';
export const GET = withAuth(async (_request, session) => {
  try { const response = successResponse({ items: await listWishlist(session.userId) }); response.headers.set('Cache-Control', 'private, no-store'); return response; }
  catch (error) { return handleApiError(error); }
});
export const POST = withAuth(async (request, session) => {
  try { const result = await saveWishlist(session.userId, wishlistInput.parse(await request.json())); return successResponse(result, result.added ? 201 : 200); }
  catch (error) { return handleApiError(error); }
});
