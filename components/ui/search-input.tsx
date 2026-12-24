'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { Input } from './input';
import { useCacheOwner } from '@/lib/offline/owner';
import { catalogSearchSuggestions, matchingSearchSuggestions, type SearchSuggestion } from '@/lib/books/search-suggestions';

type Props = Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  suggestions?: SearchSuggestion[];
  catalog?: boolean;
  onSuggestionSelect?: (suggestion: SearchSuggestion) => void;
  containerClassName?: string;
};
const empty: SearchSuggestion[] = [];

export function SearchInput({ value, onValueChange, suggestions = empty, catalog = false, onSuggestionSelect, containerClassName = '', onKeyDown, onFocus, onBlur, disabled, ...props }: Props) {
  const owner = useCacheOwner();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ above: false, maxHeight: 304 });
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const [online, setOnline] = useState(true);
  const [remote, setRemote] = useState<{ query: string; owner: string; options: SearchSuggestion[] } | null>(null);
  const [pending, setPending] = useState(false);
  const composing = useRef(false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update(); window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => { setActive(-1); }, [value]);
  useEffect(() => { setRemote(null); setDismissed(true); setActive(-1); }, [owner]);
  useEffect(() => {
    setPending(false);
    if (!catalog || !owner || !online || !focused || dismissed || disabled || value.trim().length < 3 || value.length > 300) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setPending(true);
      void catalogSearchSuggestions(value, controller.signal).then(options => {
        if (!controller.signal.aborted) setRemote({ query: value, owner, options });
      }).catch(() => { if (!controller.signal.aborted) setRemote({ query: value, owner, options: [] }); })
        .finally(() => { if (!controller.signal.aborted) setPending(false); });
    }, 600);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [value, catalog, owner, online, focused, dismissed, disabled]);
  const options = catalog ? online && remote?.query === value && remote.owner === owner ? remote.options : empty : matchingSearchSuggestions(suggestions, value);
  const open = focused && !dismissed && !disabled && options.length > 0;
  const selected = open && active >= 0 && active < options.length ? active : -1;
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const rect = root.current?.getBoundingClientRect();
      if (!rect) return;
      const visual = window.visualViewport;
      const top = visual?.offsetTop ?? 0;
      let bottom = top + (visual?.height ?? window.innerHeight);
      const navigation = document.querySelector('.mobile-nav')?.getBoundingClientRect();
      if (navigation && navigation.height > 0) bottom = Math.min(bottom, navigation.top);
      const below = bottom - rect.bottom - 8, above = rect.top - top - 8;
      const opensAbove = below < 200 && above > below;
      const maxHeight = Math.max(48, Math.min(304, opensAbove ? above : below));
      setPosition(previous => previous.above === opensAbove && previous.maxHeight === maxHeight ? previous : { above: opensAbove, maxHeight });
    };
    measure(); window.addEventListener('resize', measure); window.addEventListener('scroll', measure, true);
    window.visualViewport?.addEventListener('resize', measure); window.visualViewport?.addEventListener('scroll', measure);
    return () => {
      window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true);
      window.visualViewport?.removeEventListener('resize', measure); window.visualViewport?.removeEventListener('scroll', measure);
    };
  }, [open]);
  function choose(option: SearchSuggestion) {
    input.current?.focus();
    onValueChange(option.value); onSuggestionSelect?.(option); setDismissed(true); setActive(-1);
  }
  useEffect(() => {
    if (selected >= 0) document.getElementById(`${id}-option-${selected}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [selected, id]);
  return <div ref={root} className={`search-autocomplete ${containerClassName}`}>
    <Input {...props} ref={input} type={props.type ?? 'search'} disabled={disabled} value={value} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? `${id}-options` : undefined} aria-activedescendant={selected >= 0 ? `${id}-option-${selected}` : undefined} autoComplete="off"
      onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
      onFocus={event => { setFocused(true); setDismissed(false); onFocus?.(event); }}
      onBlur={event => { setFocused(false); setActive(-1); onBlur?.(event); }}
      onChange={event => { setActive(-1); setDismissed(false); onValueChange(event.target.value); }}
      onKeyDown={event => {
        if (composing.current || event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') { if (open || pending) { event.preventDefault(); event.stopPropagation(); } setDismissed(true); setActive(-1); }
        else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length) {
          event.preventDefault(); setDismissed(false);
          setActive(previous => event.key === 'ArrowDown' ? (previous + 1) % options.length : (previous <= 0 ? options.length - 1 : previous - 1));
        } else if (event.key === 'Enter' && selected >= 0) { event.preventDefault(); choose(options[selected]); }
        else if (event.key === 'Enter') setDismissed(true);
        if (!event.defaultPrevented) onKeyDown?.(event);
      }} />
    {open && <ul id={`${id}-options`} role="listbox" aria-label={`${props.label || props['aria-label'] || 'Search'} suggestions`} className={`search-suggestions${position.above ? ' opens-above' : ''}`} style={{ maxHeight: position.maxHeight }}>
      {options.map((option, index) => <li key={`${option.value}:${index}`} role="option" id={`${id}-option-${index}`} aria-label={`${option.value}${option.detail ? `, ${option.detail}` : ''}`} aria-selected={selected === index} className={selected === index ? 'is-active' : ''}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
        <span>{option.value}</span>{option.detail && <small>{option.detail}</small>}
      </li>)}
    </ul>}
    {catalog && pending && focused && !dismissed && <span className="search-suggestion-status" role="status">Finding suggestions…</span>}
  </div>;
}
