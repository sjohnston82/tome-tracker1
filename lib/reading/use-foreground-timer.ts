'use client'
import { useEffect, useRef, useState } from 'react'
import { measuredTick, timerDraft } from './timer'
import type { z } from 'zod'
type Draft = z.infer<typeof timerDraft>
export function useForegroundTimer(owner: string | null, sessionId: string, startPage: number) {
  const key = `tome-reading-timer:${owner}:${sessionId}`, value = useRef<Draft | null>(null), ticking = useRef(false), last = useRef(0)
  const [draft, setDraft] = useState<Draft | null>(null), [running, setRunning] = useState(false), [storageError, setStorageError] = useState(false)
  function persist() { try { if (value.current) sessionStorage.setItem(key, JSON.stringify(value.current)); else sessionStorage.removeItem(key) } catch { setStorageError(true) } }
  function tick() {
    if (!ticking.current || !value.current) return
    const now = performance.now(); value.current = { ...value.current, ms: Math.min(28800000, value.current.ms + measuredTick(last.current, now)), endedAt: new Date().toISOString() }; last.current = now
    setDraft(value.current); persist()
    if (value.current.ms >= 28800000) { ticking.current = false; setRunning(false) }
  }
  function pause() { tick(); ticking.current = false; setRunning(false); persist() }
  useEffect(() => {
    ticking.current = false; value.current = null; setDraft(null); setRunning(false); setStorageError(false)
    if (owner) try { const raw = sessionStorage.getItem(key); if (raw) { const parsed = timerDraft.safeParse(JSON.parse(raw)); if (parsed.success) { value.current = parsed.data; setDraft(parsed.data) } else sessionStorage.removeItem(key) } } catch { setStorageError(true) }
    const interval = setInterval(tick, 250), hidden = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', hidden); window.addEventListener('blur', pause); window.addEventListener('offline', pause); window.addEventListener('pagehide', pause)
    return () => { pause(); clearInterval(interval); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('blur', pause); window.removeEventListener('offline', pause); window.removeEventListener('pagehide', pause) }
  }, [key, owner])
  return { draft, running, storageError, pause, start: () => {
    if (!owner || ticking.current || document.hidden) return
    if (!value.current) { const now = new Date().toISOString(); value.current = { id: crypto.randomUUID(), beganAt: now, endedAt: now, ms: 0, startPage }; setDraft(value.current) }
    if (value.current.ms >= 28800000) return
    last.current = performance.now(); ticking.current = true; setRunning(true); persist()
  }, discard: () => { ticking.current = false; value.current = null; setDraft(null); setRunning(false); persist() } }
}
