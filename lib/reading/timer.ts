import { z } from 'zod'
const pages = { startPage: z.number().int().min(0).max(1000000).nullable(), endPage: z.number().int().min(0).max(1000000).nullable() }
const seconds = z.number().int().min(1).max(28800)
export const timeInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), requestId: z.string().uuid(), seconds, beganAt: z.iso.datetime(), endedAt: z.iso.datetime(), ...pages }).strict(),
  z.object({ action: z.literal('edit'), id: z.string().uuid(), version: z.number().int().nonnegative(), seconds, ...pages }).strict(),
  z.object({ action: z.literal('remove'), id: z.string().uuid(), version: z.number().int().nonnegative() }).strict(),
])
export type TimeEntry = { id: string; seconds: number; beganAt: string; endedAt: string; startPage: number | null; endPage: number | null; source: string; version: number }
export function measuredTick(previous: number, now: number) { const delta = now - previous; return delta >= 0 && delta <= 2000 ? delta : 0 }
export function finishEstimate(entries: TimeEntry[], remaining: number | null) {
  let pages = 0, seconds = 0, lastPage = -1, lastEnd = -Infinity, intervals = 0
  for (const entry of [...entries].sort((a, b) => a.beganAt.localeCompare(b.beganAt))) {
    if (entry.source !== 'measured' || entry.seconds < 60 || entry.startPage === null || entry.endPage === null || entry.endPage <= entry.startPage || entry.startPage < lastPage || new Date(entry.beganAt).getTime() < lastEnd) continue
    pages += entry.endPage - entry.startPage; seconds += entry.seconds; lastPage = entry.endPage; lastEnd = new Date(entry.endedAt).getTime(); intervals++
  }
  if (intervals < 3 || seconds < 1200 || pages < 20 || remaining === null || remaining <= 0) return null
  return { minutes: Math.ceil(remaining * seconds / pages / 60), pagesPerHour: Math.round(pages * 3600 / seconds), intervals }
}
export const timerDraft = z.object({ id: z.string().uuid(), ms: z.number().min(0).max(28800000), beganAt: z.iso.datetime(), endedAt: z.iso.datetime(), startPage: z.number().int().min(0).max(1000000).nullable() }).strict()
