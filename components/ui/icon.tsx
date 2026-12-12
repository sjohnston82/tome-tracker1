import type { ReactNode, SVGProps } from 'react';
export type IconName = 'library' | 'series' | 'wishlist' | 'activity' | 'scan' | 'settings' | 'plus' | 'search' | 'arrow' | 'chevron';
const paths: Record<IconName, ReactNode> = {
  library: <><path d="M3 4h4v16H3zM7 6h4v14H7zM14 4l4-1 4 16-4 1z" /></>,
  series: <path d="M12 5C8.7 3 5.3 3 2 5v15c3.3-2 6.7-2 10 0 3.3-2 6.7-2 10 0V5c-3.3-2-6.7-2-10 0ZM12 5v15" />,
  wishlist: <path d="M6 3h12v18l-6-4-6 4V3Z" />,
  activity: <><path d="M4 20h17M7 16v-5M12 16V5M17 16V8" /><circle cx="7" cy="7" r=".7" /></>,
  scan: <path d="M8 3H4v4m12-4h4v4M4 17v4h4m12-4v4h-4M7 8v8m3-8v8m4-8v8m3-8v8M2 12h20" />,
  settings: <><path d="m9 3-1 3-3 1 1 3-2 2 2 2-1 3 3 1 1 3h6l1-3 3-1-1-3 2-2-2-2 1-3-3-1-1-3H9Z" /><circle cx="12" cy="12" r="3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  chevron: <path d="m7 10 5 5 5-5" />,
};
export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}
