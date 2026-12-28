import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Install Tome Tracker', description: 'Add Tome Tracker to your iPhone, iPad or Android home screen.' };

export default function InstallPage() {
  return <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-4 pb-8 space-y-8">
    <header className="page-heading"><p className="page-kicker">Take your shelves with you</p><h1>Make room on your home screen.</h1><p className="page-subtitle">A quick setup for iPhone, iPad and Android. No app-store download needed.</p></header>
    <aside className="install-intro" aria-label="Intended app experience"><img src="/icons/tome-icon-v2-192.png" alt="" width={72} height={72} /><div><h2>Designed for the home screen</h2><p>Tome Tracker is meant to be installed and opened from its home-screen icon for everyday use. Use your browser to add it, then launch the app from your home screen.</p></div></aside>
    <div className="install-guide-grid">
      <section aria-labelledby="apple-install-title" className="install-guide-card"><p className="page-kicker">Apple · Safari</p><h2 id="apple-install-title">iPhone & iPad</h2>
        <ol>
          <li>Open this website in <strong>Safari</strong>. If you opened a link inside another app, open it in Safari first.</li>
          <li>Tap <strong>Share</strong> (the square with an upward arrow). Depending on your Safari layout, you may find Share inside the page menu.</li>
          <li>Choose <strong>Add to Home Screen</strong>. Scroll through the options if needed.</li>
          <li>If shown, turn on <strong>Open as Web App</strong>, then tap <strong>Add</strong>.</li>
          <li>Go to your home screen and tap the <strong>Tome Tracker</strong> icon.</li>
        </ol>
        <p className="text-sm text-gray-500">Missing the option? Look under <strong>Edit Actions</strong> in the Share menu and add <strong>Add to Home Screen</strong>.</p>
        <a className="text-sm underline" href="https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios" target="_blank" rel="noreferrer">Apple’s installation help ↗</a>
      </section>
      <section aria-labelledby="android-install-title" className="install-guide-card"><p className="page-kicker">Android · Chrome</p><h2 id="android-install-title">Android phones & tablets</h2>
        <ol>
          <li>Open this website in <strong>Chrome</strong>. If you opened a link inside another app, open it in Chrome first.</li>
          <li>Tap the <strong>three-dot menu (⋮)</strong> beside the address bar.</li>
          <li>Choose <strong>Install and create shortcut → Install</strong>. Some versions show <strong>Install app</strong> or <strong>Add to Home screen</strong> instead.</li>
          <li>Confirm the installation using the instructions on your phone.</li>
          <li>Go to your home screen or app drawer and open <strong>Tome Tracker</strong>. If needed, move its icon from the app drawer to your home screen.</li>
        </ol>
        <p className="text-sm text-gray-500">You can also accept Chrome’s install prompt when it appears. If you already installed it, launch it from your home screen or app drawer.</p>
        <a className="text-sm underline" href="https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&amp;hl=en" target="_blank" rel="noreferrer">Google’s installation help ↗</a>
      </section>
    </div>
    <section className="install-guide-card space-y-3"><h2>Already made an account?</h2><p>Sign in with the same email and password when you open the home-screen app. There’s no need to create another account.</p><p className="text-sm text-gray-500">For offline browsing, open your library while online and download it from Settings first. Signing in, looking up books and saving changes require a connection.</p><div className="flex flex-wrap gap-5"><Link href="/login" className="underline">Sign in</Link><Link href="/library" className="underline">Open your library</Link></div></section>
  </div>;
}
