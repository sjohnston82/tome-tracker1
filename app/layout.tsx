import { UndoProvider } from '@/components/library/undo-provider';
import type { Metadata, Viewport } from "next";
import { Inter, Lora } from "next/font/google";
import { HomeScreenNotice } from "@/components/layout/home-screen-notice";
import { Header } from "@/components/layout/header";
import { MobileNav } from "@/components/layout/mobile-nav";
import { RouteScroll } from '@/components/layout/route-scroll';
import { OfflineBanner } from "@/components/offline/offline-banner";
import { getSession } from "@/lib/auth/session";
import { ThemeProvider } from '@/lib/hooks/useTheme';
import { THEME_BOOTSTRAP } from '@/lib/theme';
import { CacheOwnerProvider } from '@/lib/offline/owner';
import { PreferencesProvider } from "@/lib/preferences";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: '--font-body', display: 'swap' });
const lora = Lora({ subsets: ['latin'], variable: '--font-editorial', display: 'swap' });

export const metadata: Metadata = {
  title: "Tome Tracker",
  description: "A home for your books. Keep your shelves, reading progress and bookshop wishlist together.",
  icons: {
    icon: [{ url: "/icons/tome-icon-v2-192.png", sizes: "192x192", type: "image/png" }, { url: "/icons/tome-icon-v2-512.png", sizes: "512x512", type: "image/png" }],
    apple: [{ url: "/icons/tome-apple-v2-180.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Tome Tracker",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f6f3ec' }, { media: '(prefers-color-scheme: dark)', color: '#171e1a' }],
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  const user = session ? { email: session.email, role: session.role } : null;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script id="theme-preference" dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
      </head>
      <body className={`${inter.variable} ${lora.variable}`}>
        <ThemeProvider><CacheOwnerProvider userId={session?.userId ?? null}>
        <PreferencesProvider><UndoProvider>
        <OfflineBanner />
        <Header user={user} />
        <RouteScroll />
        <main className={`app-main min-h-screen ${user ? 'pb-28 lg:pb-12' : 'pb-12'}`}><HomeScreenNotice />{children}</main>
        {user && <MobileNav />}
        </UndoProvider></PreferencesProvider></CacheOwnerProvider></ThemeProvider>
      </body>
    </html>
  );
}

