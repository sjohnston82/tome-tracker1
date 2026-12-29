import { z } from 'zod'

export const lifecycleEvent = z.object({
  state: z.enum(['PAUSED', 'DNF', 'READING']),
  occurredAt: z.iso.datetime(),
  reason: z.string().max(1000).default(''),
})
export const lifecycleEvents = z.array(lifecycleEvent).max(10000)
export type LifecycleEvent = z.infer<typeof lifecycleEvent>

export function readingState(events: unknown): 'READING' | 'PAUSED' | 'DNF' {
  return lifecycleEvents.parse(events ?? []).at(-1)?.state ?? 'READING'
}

// Only explicit pauses are excluded. No duration is inferred from progress gaps.
export function pausedMilliseconds(events: LifecycleEvent[], until: Date): number {
  let pausedAt: number | null = null, total = 0
  for (const event of events) {
    const at = Math.min(until.getTime(), new Date(event.occurredAt).getTime())
    if (event.state === 'PAUSED' && pausedAt === null) pausedAt = at
    else if (event.state !== 'PAUSED' && pausedAt !== null) { total += Math.max(0, at - pausedAt); pausedAt = null }
  }
  return total + (pausedAt === null ? 0 : Math.max(0, until.getTime() - pausedAt))
}
