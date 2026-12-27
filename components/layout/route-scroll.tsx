'use client';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

// Next's default scroll heuristic considers content at y=0 to be visible,
// even when the sticky header covers it. Fresh page navigation should start
// at the document top, while history and explicit anchors retain their targets.
export function RouteScroll() {
  const pathname = usePathname();
  const previous = useRef<string | null>(null);
  const historyTarget = useRef<string | null>(null);
  useEffect(() => {
    const restoring = () => { historyTarget.current = window.location.pathname; };
    window.addEventListener('popstate', restoring);
    return () => window.removeEventListener('popstate', restoring);
  }, []);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (from === null || from === pathname) return;
    const restoring = historyTarget.current === pathname;
    historyTarget.current = null;
    if (restoring || window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}
