import { enableOfflineShopping, isOfflineShoppingEnabled, cacheRevision } from '@/lib/offline/db';
async function hasShoppingAssets() {
  if (typeof caches === 'undefined') return false;
  const assets = await Promise.all(['/offline-shopping.html', '/offline-shopping.js', '/offline-shopping.css'].map(url => caches.match(url, { ignoreSearch: true })));
  return assets.every(response => response?.ok);
}
// Inspection never registers a worker or enables private device data implicitly.
export async function shoppingLaunchReady(owner: string) {
  if (process.env.NODE_ENV === 'development' || !('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  return !!registration?.active && await hasShoppingAssets() && await isOfflineShoppingEnabled(owner);
}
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
  if (!registration?.active || !await hasShoppingAssets()) return false;
  return enableOfflineShopping(owner, revision);
}
