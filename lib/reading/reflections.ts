import { z } from 'zod'
export const reflectionInput = z.object({
  workId: z.string().uuid().nullable(),
  readKey: z.string().min(1).max(100),
  version: z.number().int().nonnegative().nullable(),
  rating: z.number().min(0.25).max(5).multipleOf(0.25).nullable(),
  reflection: z.string().trim().max(5000),
  recommend: z.boolean().nullable(),
}).strict()
export type Reflection = { id: string; workId: string; sessionId: string | null; readKey: string; rating: number | null; reflection: string; recommend: boolean | null; source: string; version: number; createdAt: string; updatedAt: string }
export type ReflectionResult = { current: Reflection | null; history: Reflection[]; workId: string | null; readKey: string; workTitle: string }
