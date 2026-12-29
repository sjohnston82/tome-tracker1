'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { CurrentlyReading } from './currently-reading';
import { Icon } from '@/components/ui/icon';
import { UpNext } from './up-next';

type Author = { name: string; books: { id: string; title: string; readingStatus?: string; coverUrl?: string | null }[] };
export function LibraryOverview({ authors, authorCount, showCurrentlyReading, onChanged, onOpenBook }: { authors: Author[]; authorCount: number; showCurrentlyReading: boolean; onChanged: () => Promise<void>; onOpenBook?: (id: string) => void }) {
  const [expanded, setExpanded] = useState(true);
  const [selected, setSelected] = useState('reading');
  const [height, setHeight] = useState<number>();
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLDivElement>(null);
  const statistics = useRef<HTMLDivElement>(null);
  const nextReads = useRef<HTMLDivElement>(null);
  const scrollingTo = useRef<string | null>(null);
  const tabs = showCurrentlyReading ? ['reading', 'stats', 'queue'] : ['stats', 'queue'];
  const active = !showCurrentlyReading && selected === 'reading' ? 'stats' : selected;
  const index = tabs.indexOf(active);
  const activeIndex = useRef(index);
  activeIndex.current = index;
  const counts = authors.flatMap(author => author.books).reduce((counts, book) => {
    const key = book.readingStatus || 'UNKNOWN';
    if (key in counts) counts[key as keyof typeof counts]++;
    return counts;
  }, { READ: 0, READING: 0, UNREAD: 0, PAUSED: 0, DNF: 0, UNKNOWN: 0 });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  useEffect(() => {
    if (!expanded) return;
    const element = active === 'reading' ? reading.current : active === 'stats' ? statistics.current : nextReads.current;
    if (!element) return;
    const measure = () => setHeight(element.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, expanded, authors]);
  useEffect(() => {
    scrollingTo.current = null;
    if (expanded && viewport.current) viewport.current.scrollLeft = index * viewport.current.clientWidth;
  }, [expanded, showCurrentlyReading]);
  // Keep the selected panel aligned when the phone rotates or the viewport changes.
  useEffect(() => {
    const element = viewport.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth !== width) {
        width = element.clientWidth;
        element.scrollLeft = activeIndex.current * width;
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded]);
  function select(tab: string, focus = false) {
    setSelected(tab);
    scrollingTo.current = tab;
    const element = viewport.current;
    if (element) {
      const left = tabs.indexOf(tab) * element.clientWidth;
      if (typeof element.scrollTo === 'function') element.scrollTo({ left, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      else element.scrollLeft = left;
    }
    if (focus) document.getElementById(`${id}-tab-${tab}`)?.focus();
  }
  return <section className="library-overview mb-6" aria-label="Reading overview">
    <div className="library-overview-header">
      <h2>Reading overview</h2>
      <button type="button" className="overview-collapse" aria-expanded={expanded} aria-controls={`${id}-content`} aria-label={expanded ? 'Collapse reading overview' : 'Expand reading overview'} onClick={() => setExpanded(value => !value)}>
        <Icon name="chevron" width="16" height="16" style={{ transform: expanded ? 'rotate(180deg)' : undefined }} />
      </button>
    </div>
    <div id={`${id}-content`} hidden={!expanded}>
      <div role="tablist" aria-label="Reading overview" className="overview-tabs">
        {tabs.map((tab, tabIndex) => <button type="button" key={tab} id={`${id}-tab-${tab}`} role="tab" aria-selected={active === tab} aria-controls={`${id}-panel-${tab}`} tabIndex={active === tab ? 0 : -1} onClick={() => select(tab)} onKeyDown={event => {
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : event.key === 'ArrowRight' ? (tabIndex + 1) % tabs.length : event.key === 'ArrowLeft' ? (tabIndex - 1 + tabs.length) % tabs.length : null;
          if (next !== null) { event.preventDefault(); select(tabs[next], true); }
        }}>{tab === 'reading' ? 'Currently reading' : tab === 'queue' ? 'Up Next' : 'Collection stats'}</button>)}
      </div>
      <div className="overview-panels" ref={viewport} style={{ height }} onPointerDown={() => { scrollingTo.current = null; }} onWheel={() => { scrollingTo.current = null; }} onScroll={event => {
        const element = event.currentTarget;
        if (!element.clientWidth) return;
        const next = tabs[Math.round(element.scrollLeft / element.clientWidth)];
        if (scrollingTo.current && next !== scrollingTo.current) return;
        scrollingTo.current = null;
        if (next && next !== active) {
          const oldPanel = document.getElementById(`${id}-panel-${active}`);
          if (oldPanel?.contains(document.activeElement)) document.getElementById(`${id}-tab-${next}`)?.focus();
          setSelected(next);
        }
      }}>
        {tabs.map(tab => <div key={tab} id={`${id}-panel-${tab}`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} aria-hidden={active !== tab} inert={active !== tab} tabIndex={active === tab ? 0 : -1} className="overview-panel">
          <div ref={tab === 'reading' ? reading : tab === 'stats' ? statistics : nextReads} className="overview-panel-content">
            {tab === 'queue' ? active === 'queue' && <UpNext authors={authors} onOpenBook={onOpenBook} /> : tab === 'reading' ? <CurrentlyReading authors={authors} onChanged={onChanged} onOpenBook={onOpenBook} /> : <div className="overview-statistics">
              <p className="overview-total"><strong>{total}</strong> books <span>by {authorCount} authors</span></p>
              <div className="overview-read-progress"><span>{counts.READ} of {total} books read</span><span>{total ? Math.round(counts.READ / total * 100) : 0}%</span></div>
              <progress aria-label="Owned books read" value={counts.READ} max={total || 1} />
              <dl>{([['Read', counts.READ], ['Currently reading', counts.READING], ['Unread', counts.UNREAD], ['Paused', counts.PAUSED], ['Did not finish', counts.DNF], ['Unknown', counts.UNKNOWN]] as const).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
            </div>}
          </div>
        </div>)}
      </div>
    </div>
  </section>;
}
