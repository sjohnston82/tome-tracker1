'use client';

import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Button } from '@/components/ui/button';

type Filters = { status: string; location: string; availability: string };
const statuses: Record<string, string> = { READ: 'Read', UNREAD: 'Unread', READING: 'Currently reading', PAUSED: 'Paused', DNF: 'Did not finish', UNKNOWN: 'Unknown' };
const defaults: Filters = { status: 'all', location: 'all', availability: 'all' };

export function LibraryFilters({ value, locations, onChange }: { value: Filters; locations: string[]; onChange: (changes: Partial<Filters>) => void }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 16, top: 100 });
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const wasOpened = useRef(false);
  const chips = [
    ...(value.status !== 'all' ? [{ key: 'status' as const, label: statuses[value.status] ?? value.status }] : []),
    ...(value.location !== 'all' ? [{ key: 'location' as const, label: value.location }] : []),
    ...(value.availability !== 'all' ? [{ key: 'availability' as const, label: value.availability === 'loan' ? 'On loan' : 'At home' }] : []),
  ];

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!open || !panel) {
      if (wasOpened.current) trigger.current?.focus();
      return;
    }
    wasOpened.current = true;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (typeof panel.showModal === 'function') panel.showModal(); else panel.setAttribute('open', '');
    const place = () => {
      const button = trigger.current?.getBoundingClientRect();
      if (!button) return;
      const width = panel.getBoundingClientRect().width;
      const height = panel.getBoundingClientRect().height;
      const left = Math.max(16, Math.min(button.right - width, window.innerWidth - width - 16));
      const below = button.bottom + 8;
      const top = below + height <= window.innerHeight - 16 ? below : Math.max(16, button.top - height - 8);
      setPosition(previous => previous.left === left && previous.top === top ? previous : { left, top });
    };
    place();
    panel.querySelector<HTMLSelectElement>('select')?.focus();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    observer?.observe(panel);
    window.addEventListener('resize', place); window.visualViewport?.addEventListener('resize', place);
    return () => {
      observer?.disconnect(); window.removeEventListener('resize', place); window.visualViewport?.removeEventListener('resize', place);
      document.body.style.overflow = overflow;
      if (typeof panel.close === 'function' && panel.open) panel.close(); else panel.removeAttribute('open');
    };
  }, [open]);

  return <>
    <Button ref={trigger} type="button" variant="secondary" className="library-filter-trigger" aria-label={chips.length ? `Filters, ${chips.length} active` : 'Filters'} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(true)}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="3" fill="var(--surface)" /><circle cx="15" cy="17" r="3" fill="var(--surface)" /></svg>
      Filters{chips.length > 0 && <span aria-hidden="true">· {chips.length}</span>}
    </Button>
    <dialog id={id} ref={dialog} className="library-filter-panel" aria-labelledby={`${id}-title`} aria-modal="true" style={{ '--filter-left': `${position.left}px`, '--filter-top': `${position.top}px` } as CSSProperties}
      onCancel={event => { event.preventDefault(); setOpen(false); }} onClose={() => setOpen(false)} onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setOpen(false);
      }} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
        if (event.key !== 'Tab') return;
        const elements = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('button, select') ?? []).filter(element => !element.disabled);
        const first = elements[0], last = elements.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <div className="filter-sheet-handle" aria-hidden="true" />
      <header className="filter-panel-heading"><h2 id={`${id}-title`}>Filter your library</h2><button type="button" className="filter-close" aria-label="Close filters" onClick={() => setOpen(false)}>×</button></header>
      <div className="filter-panel-fields">
        <label htmlFor={`${id}-status`}>Reading status</label><select id={`${id}-status`} value={value.status} onChange={event => onChange({ status: event.target.value })}><option value="all">All statuses</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        <label htmlFor={`${id}-location`}>Shelf location</label><select id={`${id}-location`} value={value.location} onChange={event => onChange({ location: event.target.value })}><option value="all">All locations</option>{[...new Set([...locations, ...(value.location !== 'all' ? [value.location] : [])])].sort((a, b) => a.localeCompare(b)).map(location => <option key={location} value={location}>{location}</option>)}</select>
        <label htmlFor={`${id}-availability`}>Availability</label><select id={`${id}-availability`} value={value.availability} onChange={event => onChange({ availability: event.target.value })}><option value="all">All books</option><option value="home">At home</option><option value="loan">On loan</option></select>
      </div>
      <footer className="filter-panel-footer">{chips.length > 0 && <button type="button" className="filter-clear" onClick={() => onChange(defaults)}>Clear all</button>}<Button type="button" onClick={() => setOpen(false)}>Done</Button></footer>
    </dialog>
    {chips.length > 0 && <ul className="library-active-filters" aria-label="Active filters">{chips.map(chip => <li key={chip.key}><button type="button" aria-label={`Remove ${chip.label} filter`} onClick={() => { onChange({ [chip.key]: 'all' }); trigger.current?.focus(); }}><span>{chip.label}</span><span aria-hidden="true">×</span></button></li>)}</ul>}
  </>;
}
