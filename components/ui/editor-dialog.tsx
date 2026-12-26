'use client';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from './button';

export function EditorDialog({ title, subtitle, dirty, busy, onClose, children, className = '', fallbackFocus }: { title: string; subtitle?: string; dirty: boolean; busy: boolean; onClose: () => void; children: ReactNode; className?: string; fallbackFocus?: () => void }) {
  const id = useId(), panel = useRef<HTMLDialogElement>(null);
  const [discard, setDiscard] = useState(false);
  const lastFocus = useRef<HTMLElement | null>(null);
  const fallback = useRef(fallbackFocus); fallback.current = fallbackFocus;
  useLayoutEffect(() => {
    const element = panel.current!, opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    if (typeof element.showModal === 'function') element.showModal(); else element.setAttribute('open', '');
    element.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    return () => {
      if (typeof element.close === 'function' && element.open) element.close(); else element.removeAttribute('open');
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus(); else fallback.current?.();
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent); return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  function close() {
    if (busy) return;
    if (dirty) { lastFocus.current = document.activeElement as HTMLElement; setDiscard(true); }
    else onClose();
  }
  return <dialog ref={panel} className={`manual-add-dialog book-editor-dialog ${className}`} aria-labelledby={`${id}-title`} aria-modal="true" onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
  }}>
    <div className="manual-add-handle" aria-hidden="true" />
    <header className="manual-add-heading"><div><h2 id={`${id}-title`}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="filter-close" disabled={busy} aria-label={`Close ${title.toLowerCase()}`} onClick={close}>×</button></header>
    {discard && <section aria-label="Unsaved changes" className="space-y-4"><h3>Discard your changes?</h3><p>Your unsaved edits will be lost.</p><div className="flex flex-wrap gap-3"><Button autoFocus type="button" variant="secondary" onClick={() => { setDiscard(false); requestAnimationFrame(() => lastFocus.current?.focus()); }}>Keep editing</Button><Button type="button" variant="danger" onClick={onClose}>Discard changes</Button></div></section>}
    <div hidden={discard}>{children}</div>
  </dialog>;
}
