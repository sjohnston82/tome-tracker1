'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { calendarDate, type ReadingActivity } from '@/lib/reading/activity'
import { goalInput, goalProgress, type ReadingGoals as Goals } from '@/lib/reading/goals'
export function ReadingGoals({ activity }: { activity: ReadingActivity }) {
  const [opened, setOpened] = useState(false)
  return <details className="border rounded-xl p-4" onToggle={event => { if (event.currentTarget.open) setOpened(true) }}><summary className="cursor-pointer font-medium">Reading goals (optional)</summary>{opened && <GoalEditor key={activity.year} activity={activity} />}</details>
}
export function GoalEditor({ activity }: { activity: ReadingActivity }) {
  const [saved, setSaved] = useState<Goals | null>(null), [books, setBooks] = useState(''), [pages, setPages] = useState(''), [rereads, setRereads] = useState(true), [month, setMonth] = useState(() => calendarDate(activity.timeZone)(activity.generatedAt).month), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [reload, setReload] = useState(0)
  const scope = useRef(activity.year); scope.current = activity.year
  function populate(goals: Goals) { setSaved(goals); setBooks(goals.bookTarget?.toString() ?? ''); setPages(goals.monthlyPageTarget?.toString() ?? ''); setRereads(goals.countRereads) }
  useEffect(() => {
    const controller = new AbortController(); setSaved(null); setError('')
    fetch(`/api/reading/goals?year=${activity.year}`, { cache: 'no-store', signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Unable to load goals.'); const goals = goalInput.parse(data); if (!controller.signal.aborted) populate(goals) }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load goals.') })
    return () => controller.abort()
  }, [activity.year, reload])
  async function save() {
    if (!saved || busy) return
    const year = activity.year; setBusy(true); setError(''); setNotice('')
    try {
      const input = goalInput.parse({ year, revision: saved.revision, bookTarget: books ? Number(books) : null, monthlyPageTarget: pages ? Number(pages) : null, countRereads: rereads })
      const response = await fetch('/api/reading/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }), data = await response.json()
      if (!response.ok) throw new Error(data.message ?? 'Unable to save goals.')
      if (scope.current === year) { populate(goalInput.parse(data)); setNotice('Reading goals saved.') }
    } catch (error) { if (scope.current === year) setError(error instanceof Error ? error.message : 'Unable to save goals. Your choices are kept.') }
    finally { if (scope.current === year) setBusy(false) }
  }
  const progress = saved ? goalProgress(saved, activity, month) : null
  return <section className="space-y-4 pt-4" aria-label="Optional reading goals">
    <p className="text-sm text-gray-500">Set a goal only if it helps. Blank targets disable that goal. We count recorded activity, including logged DNF pages, and never invent historical reading.</p>
    {error && <p role="alert">{error} <button type="button" className="underline" disabled={busy} onClick={() => setReload(value => value + 1)}>Discard changes and reload goals</button></p>}{notice && <p role="status">{notice}</p>}
    {!saved && !error && <p role="status">Loading reading goals…</p>}
    {saved && progress && <><form className="space-y-3" onSubmit={event => { event.preventDefault(); void save() }}><div className="grid sm:grid-cols-2 gap-3"><Input label={`Finished-book target for ${activity.year}`} type="number" min={1} max={10000} value={books} onChange={event => setBooks(event.target.value)} /><Input label="Monthly logged-page target" type="number" min={1} max={1000000} value={pages} onChange={event => setPages(event.target.value)} /></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rereads} onChange={event => setRereads(event.target.checked)} />Count completed rereading sessions toward the book goal</label><p className="text-xs text-gray-500">With rereads off, each library book counts once per year. {activity.undatedReadBooks} historical Read books have no finish date and are excluded.</p><Button type="submit" size="sm" disabled={busy}>Save goals</Button></form>
    {saved.bookTarget != null && <div className="space-y-1"><p>{progress.books} / {saved.bookTarget} {saved.countRereads ? 'completed reads' : 'distinct library books'} in {activity.year}</p><progress className="book-page-progress w-full" aria-label="Annual reading goal" value={Math.min(progress.books, saved.bookTarget)} max={saved.bookTarget} /></div>}
    {saved.monthlyPageTarget != null && <div className="space-y-2"><label className="text-sm">Goal month<select className="border rounded-lg p-2 ml-2" value={month} onChange={event => setMonth(Number(event.target.value))}>{activity.months.map(item => <option key={item.month} value={item.month}>{item.label}</option>)}</select></label><p>{progress.pages} / {saved.monthlyPageTarget} pages logged</p><progress className="book-page-progress w-full" aria-label="Monthly page goal" value={Math.min(progress.pages, saved.monthlyPageTarget)} max={saved.monthlyPageTarget} /></div>}
    </>}
  </section>
}
