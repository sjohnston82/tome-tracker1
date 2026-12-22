import { withAuth } from '@/lib/api/withAuth';
import { successResponse, handleApiError } from '@/lib/api/response';
import { getRecommendations } from '@/lib/recommendations/service';
export const GET = withAuth(async (_request, session) => {
  try { const response = successResponse(await getRecommendations(session.userId)); response.headers.set('Cache-Control', 'private, no-store'); return response; }
  catch (error) { return handleApiError(error); }
});
