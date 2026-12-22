"use client";
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui/icon';
const items: { href: string; label: string; icon: IconName }[] = [
  { href: '/library', label: 'Library', icon: 'library' },
  { href: '/series', label: 'Series', icon: 'series' },
  { href: '/wishlist', label: 'Wishlist', icon: 'wishlist' },
  { href: '/activity', label: 'Activity', icon: 'activity' },
  { href: '/scan', label: 'Scan', icon: 'scan' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
];
export function MobileNav() {
  const pathname = usePathname();
  const selected = (href: string) => pathname.startsWith(href) || (href === '/wishlist' && pathname.startsWith('/shopping'));
  return <nav aria-label="Mobile navigation" className="mobile-nav fixed bottom-0 left-0 right-0 lg:hidden z-50"><div className="max-w-xl mx-auto grid grid-cols-6">{items.map(item => <Link key={item.href} href={item.href} aria-current={selected(item.href) ? 'page' : undefined} className={`mobile-nav-link ${selected(item.href) ? 'is-current' : ''}`}><span className="mobile-nav-icon"><Icon name={item.icon} /></span><span>{item.label}</span></Link>)}</div></nav>;
}
