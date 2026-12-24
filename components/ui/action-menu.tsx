'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from './button';
import { Icon } from './icon';

type Action = { label: string; href: string; onSelect?: never } | { label: string; href?: never; onSelect: () => void };

export function ActionMenu({ label, items, add = false }: { label: string; items: Action[]; add?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const initialFocus = useRef(0);
  useEffect(() => {
    if (!open) return;
    const entries = () => menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    entries()?.[initialFocus.current === -1 ? items.length - 1 : 0]?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, items.length]);
  function close(restore = false) { setOpen(false); if (restore) trigger.current?.focus(); }
  return <div className="action-menu" ref={root} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close(true); }
  }}>
    <Button ref={trigger} type="button" size="sm" variant="secondary" className={add ? '' : 'action-menu-dots'} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => { initialFocus.current = 0; setOpen(value => !value); }} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); initialFocus.current = event.key === 'ArrowUp' ? -1 : 0; setOpen(true); }
      }}>
      {add ? <><Icon name="plus" width="16" height="16" />Add<Icon name="chevron" width="14" height="14" /></> : <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="12" cy="19" r="1.7" /></svg>}
    </Button>
    {open && <div id={id} ref={menu} role="menu" aria-label={label} className="action-menu-panel" onKeyDown={event => {
      const entries = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
      const current = entries.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : event.key === 'ArrowDown' ? (current + 1) % entries.length : event.key === 'ArrowUp' ? (current - 1 + entries.length) % entries.length : null;
      if (next !== null) { event.preventDefault(); entries[next]?.focus(); }
    }}>
      {items.map(item => item.href !== undefined ? <Link key={item.label} role="menuitem" tabIndex={-1} href={item.href} onClick={() => close()}>{item.label}</Link> : <button key={item.label} role="menuitem" tabIndex={-1} type="button" onClick={() => { close(true); item.onSelect(); }}>{item.label}</button>)}
    </div>}
  </div>;
}
