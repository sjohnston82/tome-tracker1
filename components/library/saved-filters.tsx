'use client'
import { useEffect, useRef, useState } from 'react'
import { useCacheOwner } from '@/lib/offline/owner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SavedFilterValues, SavedViews } from '@/lib/library/saved-filters'
export function SavedFilters({ value, onApply }: { value: SavedFilterValues; onApply: (filters: SavedFilterValues) => void }) {
  const owner = useCacheOwner(), scope = useRef(owner); scope.current = owner
  const [state, setState] = useState<SavedViews | null>(null), [selected, setSelected] = useState(''), [name, setName] = useState(''), [creating, setCreating] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController(); setState(null); setSelected(''); setName(''); setCreating(false); setError(''); setBusy(false)
    if (owner) fetch('/api/library/saved-filters', { cache: 'no-store', signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Unable to load saved views.'); if (!controller.signal.aborted) setState(data) }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load saved views.') })
    return () => controller.abort()
  }, [owner, reload])
  if (!owner) return null
  const chosen = state?.views.find(view => view.id === selected)
  const changed = chosen && JSON.stringify(chosen.filters) !== JSON.stringify(value)
  async function save(action: 'save' | 'remove', update = false) {
    if (busy || !state) return
    const currentOwner = owner; setBusy(true); setError('')
    try {
      const body = action === 'remove' ? { action, revision: state.revision, id: selected } : { action, revision: state.revision, id: update ? selected : null, name: update ? chosen!.name : name, filters: value }
      const response = await fetch('/api/library/saved-filters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), data = await response.json()
      if (!response.ok) throw new Error(data.message ?? 'Unable to save this view.')
      if (scope.current === currentOwner) { setState(data); setName(''); setCreating(false); if (action === 'remove') setSelected(''); else setSelected(update ? selected : data.views.find((view: { name: string }) => view.name === name.trim())?.id ?? '') }
    } catch (error) { if (scope.current === currentOwner) setError(error instanceof Error ? error.message : 'The view could not be saved. Your name is kept.') }
    finally { if (scope.current === currentOwner) setBusy(false) }
  }
  return <section aria-label="Saved library views" className="space-y-3 border-t pt-4 mt-4">
    {!state && !error && <p role="status" className="text-sm">Loading saved views…</p>}
    {error && <p role="alert" className="text-sm">{error} <button type="button" className="underline" disabled={busy} onClick={() => setReload(value => value + 1)}>Reload saved views</button></p>}
    {state && <><label className="block text-sm">Saved view<select className="block w-full p-2 border rounded-lg mt-1" disabled={busy} value={changed ? '' : selected} onChange={event => { const view = state.views.find(view => view.id === event.target.value); setSelected(event.target.value); if (view) onApply(view.filters) }}><option value="">Current custom filters</option>{state.views.map(view => <option key={view.id} value={view.id}>{view.name}</option>)}</select></label>
    {creating ? <form className="space-y-2" onSubmit={event => { event.preventDefault(); void save('save') }}><Input label="View name" maxLength={60} required value={name} disabled={busy} placeholder="Unread fantasy at home" onChange={event => setName(event.target.value)} /><div className="flex gap-3"><Button type="submit" size="sm" disabled={busy || !name.trim()}>Save view</Button><button type="button" className="text-sm underline" disabled={busy} onClick={() => { setCreating(false); setName('') }}>Cancel view</button></div></form> : <div className="flex flex-wrap gap-3 text-sm"><button type="button" className="underline" disabled={busy || state.views.length >= 20} onClick={() => setCreating(true)}>Save current filters as a view</button>{chosen && <><button type="button" className="underline" disabled={busy || !changed} onClick={() => void save('save', true)}>Update {chosen.name}</button><button type="button" className="underline" disabled={busy} onClick={() => void save('remove')}>Remove saved view</button></>}</div>}
    <p className="text-xs text-gray-500">Views remember search and filters, not a fixed list of books. New matching books appear automatically.</p></>}
  </section>
}
