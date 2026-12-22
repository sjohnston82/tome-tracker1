import { enableOfflineShopping, cacheRevision } from '@/lib/offline/db';
export async function prepareShoppingLaunch(owner: string) {
  if (process.env.NODE_ENV === 'development') return false;
  const revision = cacheRevision();
  if (!('serviceWorker' in navigator) || typeof caches === 'undefined') return false;
  let registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) {
    // App Router builds may not execute next-pwa's Pages Router registration entry.
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { registration = await Promise.race([navigator.serviceWorker.ready, new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 15000); })]); }
    finally { if (timer) clearTimeout(timer); }
  }
  if (!registration?.active || !await caches.match('/offline-shopping.html', { ignoreSearch: true }) || !await caches.match('/offline-shopping.js', { ignoreSearch: true }) || !await caches.match('/offline-shopping.css', { ignoreSearch: true })) return false;
  return enableOfflineShopping(owner, revision);
}
