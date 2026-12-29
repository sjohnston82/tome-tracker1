'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
type Filters = { search: string; status: string; location: string; availability: string; genre: string; tag: string; groupBySeries: boolean | null; expandedAuthors: string[] | null };
const defaults: Filters = { search: '', status: 'all', location: 'all', availability: 'all', genre: 'all', tag: 'all', groupBySeries: null, expandedAuthors: null };
export function parseLibraryMemory(value: unknown): Filters & { y: number } {
  const v = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return { search: typeof v.search === 'string' ? v.search.slice(0, 300) : '', status: ['all', 'READ', 'UNREAD', 'READING', 'UNKNOWN', 'PAUSED', 'DNF'].includes(String(v.status)) ? String(v.status) : 'all', location: typeof v.location === 'string' ? v.location.slice(0, 200) : 'all', availability: ['all', 'home', 'loan'].includes(String(v.availability)) ? String(v.availability) : 'all', genre: typeof v.genre === 'string' ? v.genre.slice(0, 100) : 'all', tag: typeof v.tag === 'string' ? v.tag.slice(0, 50) : 'all', groupBySeries: typeof v.groupBySeries === 'boolean' ? v.groupBySeries : null, expandedAuthors: Array.isArray(v.expandedAuthors) ? v.expandedAuthors.filter((id): id is string => typeof id === 'string').slice(0, 10000) : null, y: typeof v.y === 'number' && Number.isFinite(v.y) ? Math.max(0, Math.min(v.y, 1_000_000)) : 0 };
}
export function useLibraryMemory(owner: string | null, loaded: boolean) {
  const key = `tome-library-view:${owner ?? 'guest'}`;
  const [state, setState] = useState<{ key: string; value: Filters }>({ key: '', value: defaults });
  const ready = state.key === key;
  const current = useRef({ key, value: ready ? state.value : defaults, y: 0 });
  const target = useRef({ key, y: 0 });
  const restored = useRef('');
  if (current.current.key !== key) current.current = { key, value: defaults, y: 0 };
  if (ready) current.current.value = state.value;
  useEffect(() => {
    let parsed = parseLibraryMemory(null);
    try { parsed = parseLibraryMemory(JSON.parse(sessionStorage.getItem(key) || 'null')); } catch { /* Memory is optional. */ }
    current.current = { key, value: parsed, y: parsed.y }; target.current = { key, y: parsed.y }; restored.current = '';
    setState({ key, value: parsed });
  }, [key]);
  useEffect(() => {
    if (!ready || !loaded || restored.current === key) return;
    restored.current = key;
    let stopped = false;
    const cancel = () => { stopped = true; };
    const apply = () => { if (!stopped) window.scrollTo({ top: target.current.y, behavior: 'instant' }); };
    const frame = requestAnimationFrame(apply);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    const page = document.querySelector('.indexed-page'); if (page) observer?.observe(page);
    const timer = setTimeout(() => { observer?.disconnect(); }, 1000);
    window.addEventListener('pointerdown', cancel); window.addEventListener('wheel', cancel, { passive: true }); window.addEventListener('touchstart', cancel, { passive: true }); window.addEventListener('keydown', cancel);
    return () => { stopped = true; cancelAnimationFrame(frame); clearTimeout(timer); observer?.disconnect(); window.removeEventListener('pointerdown', cancel); window.removeEventListener('wheel', cancel); window.removeEventListener('touchstart', cancel); window.removeEventListener('keydown', cancel); };
  }, [key, ready, loaded]);
  useLayoutEffect(() => {
    const persist = () => { if (restored.current !== key || current.current.key !== key) return; try { sessionStorage.setItem(key, JSON.stringify({ ...current.current.value, y: current.current.y })); } catch { /* Storage may be unavailable. */ } };
    const save = () => { if (restored.current !== key || current.current.key !== key) return; current.current.y = window.scrollY; persist(); };
    window.addEventListener('scroll', save, { passive: true }); window.addEventListener('pagehide', save);
    // Capture the exact position at navigation intent too: an animated scroll
    // can finish between its last scroll event and a click/keyboard navigation.
    window.addEventListener('pointerdown', save, true); window.addEventListener('keydown', save, true);
    // Remove the outgoing page's listener before a new route resets scrolling.
    // Reading window.scrollY in cleanup could save the next page's position.
    return () => { persist(); window.removeEventListener('scroll', save); window.removeEventListener('pagehide', save); window.removeEventListener('pointerdown', save, true); window.removeEventListener('keydown', save, true); };
  }, [key]);
  const update = (changes: Partial<Filters>) => {
    const next = { ...current.current.value, ...changes }; current.current.value = next; current.current.y = window.scrollY; setState({ key, value: next });
    try { sessionStorage.setItem(key, JSON.stringify({ ...next, y: window.scrollY })); } catch { /* This visit still works. */ }
  };
  return { value: ready ? state.value : defaults, ready, update };
}
