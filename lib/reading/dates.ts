import { z } from 'zod'
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1) return false
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value
}, 'Use a real calendar date from 1900 onward.')
export const isFinishedRead = (session: { finishedAt: unknown; finishedOn?: string | null } | null) => !!session && (!!session.finishedAt || !!session.finishedOn)
