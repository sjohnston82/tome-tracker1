"use client";
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '@/components/ui/icon';
import { BrandMark } from '@/components/ui/brand-mark';

export function Header({ user }: { user: { email: string; role: string } | null }) {
  const pathname = usePathname();
  const selected = (href: string) => pathname.startsWith(href) || (href === '/wishlist' && pathname.startsWith('/shopping'));
  const links = [['/library', 'Library'], ['/series', 'Series'], ['/wishlist', 'Wishlist'], ['/activity', 'Activity'], ['/scan', 'Scan'], ['/settings', 'Settings']];
  return <header className="app-header sticky top-0 z-50">
    <div className="max-w-7xl mx-auto px-5 sm:px-8 flex items-center justify-between gap-3 lg:gap-6 h-[var(--app-header-height)]">
      <Link href={user ? '/library' : '/'} className="app-brand flex items-center gap-3 shrink-0" aria-label="Tome Tracker home">
        <span className="brand-mark"><BrandMark width={42} height={42} /></span>
        <span>Tome Tracker<span className="brand-subtitle">A home for your books</span></span>
      </Link>
      {user ? <>
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1 h-full">{links.map(([href, label]) => <Link key={href} href={href} aria-current={selected(href) ? 'page' : undefined} className={`desktop-nav-link ${selected(href) ? 'is-current' : ''}`}>{label}</Link>)}</nav>
        <Link href="/scan" className="lg:hidden header-scan" aria-label="Scan a book"><Icon name="scan" /></Link>
      </> : <div className="flex items-center gap-4 text-sm"><Link href="/login" className="text-gray-600 hover:text-blue-700">Login</Link><Link href="/register" className="signup-link">Sign Up</Link></div>}
    </div>
  </header>;
}
