"use client";

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

export function HomeScreenNotice() {
  const pathname = usePathname();
  const [mobile, setMobile] = useState(false);
  const [standalone, setStandalone] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setMobile(apple || /Android/i.test(navigator.userAgent));
    const display = window.matchMedia?.('(display-mode: standalone)');
    const update = () => setStandalone(!!display?.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    update(); display?.addEventListener?.('change', update);
    try { setDismissed(sessionStorage.getItem('tome-home-screen-reminder-dismissed') === 'yes'); } catch { /* Browsing remains available without storage. */ }
    return () => display?.removeEventListener?.('change', update);
  }, []);
  if (!mobile || standalone || dismissed || pathname === '/install') return null;
  return <aside aria-label="Home screen installation" className="home-screen-notice">
    <div><strong>Made for your home screen</strong><p>Tome Tracker is designed to be installed and launched from its home-screen icon.</p><Link href="/install">How to install on iPhone or Android →</Link></div>
    <button type="button" aria-label="Dismiss installation reminder" onClick={() => { setDismissed(true); try { sessionStorage.setItem('tome-home-screen-reminder-dismissed', 'yes'); } catch { /* Dismiss for this visit even if storage is blocked. */ } }}>Not now</button>
  </aside>;
}
