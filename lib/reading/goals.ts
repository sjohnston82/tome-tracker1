import { z } from 'zod'
import type { ReadingActivity } from './activity'
export const GOAL_PREFIX = 'tome:reading-goals:'
export const goalValues = z.object({ year: z.number().int().min(1900).max(9999), bookTarget: z.number().int().min(1).max(10000).nullable(), monthlyPageTarget: z.number().int().min(1).max(1000000).nullable(), countRereads: z.boolean() })
export const goalInput = goalValues.extend({ revision: z.string().uuid().nullable() }).strict()
export type ReadingGoals = z.infer<typeof goalInput>
export function goalProgress(goals: ReadingGoals, activity: ReadingActivity, month: number) {
  const count = goals.countRereads ? activity.totals.completedReads : activity.totals.books
  const pages = activity.months.find(item => item.month === month)?.pages ?? 0
  const percent = (value: number, target: number | null) => target ? Math.min(100, Math.round(value / target * 100)) : null
  return { books: count, pages, bookPercent: percent(count, goals.bookTarget), pagePercent: percent(pages, goals.monthlyPageTarget) }
}
export function validGoalReport(dataset: string, report: unknown) {
  if (!dataset.startsWith(GOAL_PREFIX)) return true
  const parsed = goalInput.safeParse(report)
  return parsed.success && parsed.data.revision !== null && dataset === `${GOAL_PREFIX}${parsed.data.year}`
}
