'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useBookFormState } from './book-surface-state'
import type { ReflectionResult } from '@/lib/reading/reflections'
export function ReflectionSection({ bookId, label = 'Your rating & reflection', className = '', onSaved, basePath }: { bookId: string; basePath?: string; label?: string; className?: string; onSaved?: () => void | Promise<void> }) {
  const [opened, setOpened] = useState(false)
  return <details className={className} onToggle={event => { if (event.currentTarget.open) setOpened(true) }}><summary className="cursor-pointer text-sm">{label}</summary>{opened && <ReadingReflection bookId={bookId} basePath={basePath} onSaved={onSaved} />}</details>
}
export function ReadingReflection({ bookId, onSaved, basePath }: { bookId: string; basePath?: string; onSaved?: () => void | Promise<void> }) {
  const [data, setData] = useState<ReflectionResult | null>(null), [rating, setRating] = useState(''), [reflection, setReflection] = useState(''), [recommend, setRecommend] = useState(''), [error, setError] = useState(''), [saved, setSaved] = useState(false), [busy, setBusy] = useState(false)
  const scope = useRef(bookId); scope.current = bookId
  const [reload, setReload] = useState(0)
  const draft = JSON.stringify([rating, reflection, recommend]), original = useRef(draft)
  useBookFormState(data !== null && draft !== original.current, busy)
  function populate(result: ReflectionResult) {
    setData(result); const current = result.current
    const values = [current?.rating?.toString() ?? '', current?.reflection ?? '', current?.recommend == null ? '' : String(current.recommend)]
    original.current = JSON.stringify(values); setRating(values[0]); setReflection(values[1]); setRecommend(values[2])
  }
  useEffect(() => {
    const controller = new AbortController(); setData(null); setError(''); setSaved(false)
    fetch(`${basePath ?? `/api/books/${bookId}`}/reflection`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const result = await response.json(); if (!response.ok) throw new Error(result.message ?? 'Unable to load your reflection.')
      if (!controller.signal.aborted) populate(result)
    }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load your reflection.') })
    return () => controller.abort()
  }, [bookId, basePath, reload])
  async function save() {
    if (busy || !data) return
    const id = bookId; setBusy(true); setError(''); setSaved(false)
    try {
      const response = await fetch(`/api/books/${id}/reflection`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workId: data.workId, readKey: data.readKey, version: data.current?.version ?? null, rating: rating ? Number(rating) : null, reflection, recommend: recommend === '' ? null : recommend === 'true' }) }), result = await response.json()
      if (!response.ok) throw new Error(result.message ?? 'Unable to save your reflection.')
      if (scope.current === id) { populate(result); setSaved(true) }
      try { await onSaved?.() } catch { /* The reflection is committed; a library refresh can be retried independently. */ }
    } catch (error) { if (scope.current === id) setError(error instanceof Error ? error.message : 'Unable to save your reflection. Your draft is kept.') }
    finally { if (scope.current === id) setBusy(false) }
  }
  return <section className="space-y-3" aria-label="Your reading reflection">
    <p className="text-sm text-gray-500">Optional and private. Rate the story, not your copy’s condition. Editions share an overall opinion; completed rereads keep separate reflections.</p>
    {error && <div role="alert"><p>{error} Your draft has not been discarded.</p><button type="button" disabled={busy} className="text-sm underline" onClick={() => setReload(value => value + 1)}>Discard draft and reload saved reflection</button></div>}{saved && <p role="status">Reflection saved.</p>}
    {!data && !error && <p role="status">Loading your reflection…</p>}
    {data && <><form className="space-y-3" onSubmit={event => { event.preventDefault(); void save() }}>
      <p className="text-sm">{data.workTitle} · {data.readKey === 'overall' ? 'Overall opinion' : 'This completed read'}</p>
      <label className="block text-sm">Your rating<select className="block border rounded-lg p-2 mt-1" value={rating} disabled={busy} onChange={event => { setRating(event.target.value); setSaved(false) }}><option value="">Unrated</option>{Array.from({ length: 20 }, (_, index) => (index + 1) / 4).map(value => <option key={value} value={value}>{value} / 5</option>)}</select></label>
      <label className="block text-sm">Your reflection<textarea className="block w-full rounded-lg border p-3 mt-1" rows={3} maxLength={5000} value={reflection} disabled={busy} onChange={event => { setReflection(event.target.value); setSaved(false) }} placeholder="What would you like to remember?" /></label>
      <label className="block text-sm">Would you recommend it?<select className="block border rounded-lg p-2 mt-1" value={recommend} disabled={busy} onChange={event => setRecommend(event.target.value)}><option value="">No opinion</option><option value="true">Yes</option><option value="false">No</option></select></label>
      <div className="flex gap-3"><Button size="sm" type="submit" disabled={busy || draft === original.current}>Save reflection</Button>{draft !== original.current && <Button size="sm" type="button" variant="secondary" disabled={busy} onClick={() => populate(data)}>Cancel changes</Button>}</div>
    </form>{!!data.history.filter(item => item.id !== data.current?.id).length && <details><summary className="text-sm cursor-pointer">Earlier reflections</summary><ul className="space-y-3 mt-3">{data.history.filter(item => item.id !== data.current?.id).map(item => <li key={item.id} className="text-sm border-b pb-2"><p>{item.readKey === 'overall' ? 'Overall opinion' : 'Earlier read'} · {item.rating == null ? 'Unrated' : `${item.rating}/5`}</p><p className="whitespace-pre-wrap break-words">{item.reflection}</p></li>)}</ul></details>}</>}
  </section>
}
