import { z } from 'zod';
import { DEFAULT_GENRES, GENRES, type GenreId } from '@/lib/recommendations/genres';
import { withAuth } from '@/lib/api/withAuth';
import { successResponse, handleApiError } from '@/lib/api/response';
import { getRecommendations } from '@/lib/recommendations/service';
export const GET = withAuth(async (request, session) => {
  try { const values = request.nextUrl.searchParams.getAll('genre'); const genres = values.length ? z.array(z.enum(GENRES.map(genre => genre.id) as [GenreId, ...GenreId[]])).min(1).max(4).refine(values => new Set(values).size === values.length, 'Choose different genres').parse(values) : DEFAULT_GENRES; const response = successResponse(await getRecommendations(session.userId, genres)); response.headers.set('Cache-Control', 'private, no-store'); return response; }
  catch (error) { return handleApiError(error); }
});
