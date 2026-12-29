'use client'
import Link from 'next/link'
import { readingHref } from '@/lib/reading/parent'
import { useState } from 'react'
import { calendarDate, type ReadingActivity } from '@/lib/reading/activity'
import { calendarCells } from '@/lib/reading/recap'
export function ReadingCalendar({ activity }: { activity: ReadingActivity }) {
  const [opened, setOpened] = useState(false)
  const [month, setMonth] = useState(() => calendarDate(activity.timeZone)(activity.generatedAt).month), [day, setDay] = useState<string | null>(null)
  const selected = activity.days?.find(item => item.day === day)
  return <details className="border rounded-xl p-4" onToggle={event => { if (event.currentTarget.open) setOpened(true) }}><summary className="cursor-pointer font-medium">Reading calendar</summary>{opened && <section className="space-y-4 pt-4" aria-label="Reading calendar">
    <p className="text-sm text-gray-500">Calendar dates in {activity.timeZone.replaceAll('_', ' ')}. Highlighted days have recorded activity; gaps are not filled in.</p>
    <label className="text-sm">Calendar month<select className="border rounded-lg p-2 ml-2" value={month} onChange={event => { setMonth(Number(event.target.value)); setDay(null) }}>{activity.months.map(item => <option key={item.month} value={item.month}>{item.label} {activity.year}</option>)}</select></label>
    <div className="grid grid-cols-7 gap-1 max-w-xl">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(label => <span className="text-center text-xs text-gray-500 py-2" key={label}>{label}</span>)}{calendarCells(activity.year, month).map((date, index) => {
      if (!date) return <span key={`blank-${index}`} aria-hidden="true" />
      const entry = activity.days?.find(item => item.day === date)
      return <button key={date} type="button" aria-pressed={date === day} aria-label={`${date}: ${entry?.pages ?? 0} pages logged, ${entry?.finished.length ?? 0} completed reads`} className={`rounded-lg border p-2 min-h-12 text-sm ${date === day ? 'ring-2 ring-blue-500' : ''} ${entry?.pages ? 'bg-blue-50 dark:bg-blue-950' : 'bg-transparent'} hover:border-blue-500`} onClick={() => setDay(date)}><span>{Number(date.slice(-2))}</span>{entry && <span className="block text-xs">{entry.pages ? `${entry.pages}p` : '·'}{entry.finished.length ? ' ✓' : ''}</span>}</button>
    })}</div>
    {day && <div role="region" aria-label={`Reading on ${day}`} className="border rounded-xl p-4 space-y-2"><h3 className="font-medium">{day}</h3><p className="text-sm">{selected?.pages ?? 0} newly logged pages · {selected?.entries ?? 0} progress entries · {selected?.finished.length ?? 0} completed reads</p>{!selected && <p className="text-sm text-gray-500">No recorded activity for this date.</p>}<ul className="space-y-2">{selected?.books.map(book => <li key={book.bookId} className="text-sm"><Link className="underline" href={readingHref(book.bookId)}>{book.title}</Link> · {book.pages} new pages</li>)}</ul>{!!selected?.finished.length && <ul className="text-sm space-y-1">{selected.finished.map(read => <li key={read.sessionId}>Finished: <Link className="underline" href={readingHref(read.bookId)}>{read.title}</Link></li>)}</ul>}</div>}
  </section>}</details>
}
