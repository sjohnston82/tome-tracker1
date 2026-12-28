"use client";
import { useEffect, useState } from 'react';
import { shoppingLaunchReady } from '@/lib/shopping/device';

export function ShoppingDeviceStatus({ owner, syncedAt, savedAt, busy }: { owner: string; syncedAt: string; savedAt: string | null; busy: boolean }) {
  const key = JSON.stringify([owner, syncedAt, savedAt, busy]);
  const [status, setStatus] = useState<{ key: string; ready: boolean } | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    let active = true;
    const check = () => { setNow(Date.now()); void shoppingLaunchReady(owner).then(ready => { if (active) setStatus({ key, ready: !!savedAt && ready }); }).catch(() => { if (active) setStatus({ key, ready: false }); }); };
    check(); const timer = setInterval(check, 60000);
    window.addEventListener('focus', check);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', check); };
  }, [owner, savedAt, key]);
  const stale = now > 0 && now - Date.parse(syncedAt) > 24 * 60 * 60 * 1000;
  return <div className="mt-3 space-y-1 text-sm" aria-label="Offline device status">
    <p className="font-semibold">{status?.key !== key ? 'Checking offline reopening…' : status.ready ? 'Ready to reopen offline' : 'Offline reopening needs preparation'}</p>
    {(status?.key === key && !status.ready || process.env.NODE_ENV === 'development') && <p>{status?.key === key && !status.ready && 'Choose Save for shopping while connected. '}{process.env.NODE_ENV === 'development' && 'Offline reopening is available in the installed production app; development does not cache the offline screen.'}</p>}
    {stale && <p className="text-amber-700 dark:text-amber-300">Your ownership check is more than a day old. Refresh when connected before deciding whether to buy.</p>}
  </div>;
}
