import { z } from 'zod';
export const feedbackInput = z.object({
  kind: z.enum(['bug', 'feedback']),
  message: z.string().trim().min(10, 'Please include at least 10 characters.').max(4000),
  includeEmail: z.boolean().default(false),
  requestId: z.string().uuid(),
}).strict();
export type FeedbackInput = z.infer<typeof feedbackInput>;
