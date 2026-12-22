import type { NextConfig } from "next";
import withPWA from "next-pwa";

const withPWAConfig = withPWA({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
  cacheStartUrl: false,
  dynamicStartUrl: false,
  fallbacks: { document: "/offline-shopping.html" },
  runtimeCaching: [
    {
      urlPattern: ({ request, url }: { request: Request; url: URL }) => request.mode === "navigate" && url.origin === self.location.origin,
      handler: "NetworkOnly",
      options: { cacheName: "page-navigation" },
    },
    {
      urlPattern: /^https:\/\/covers\.openlibrary\.org\/.*/i,
      handler: "NetworkFirst",
      options: {
        cacheName: "cover-images",
        networkTimeoutSeconds: 5,
        expiration: {
          maxEntries: 500,
          maxAgeSeconds: 60 * 60 * 24 * 30,
        },
      },
    },
    {
      urlPattern: /^https:\/\/books\.google\.com\/books\/content.*/i,
      handler: "NetworkFirst",
      options: {
        cacheName: "google-covers",
        networkTimeoutSeconds: 5,
        expiration: {
          maxEntries: 500,
          maxAgeSeconds: 60 * 60 * 24 * 30,
        },
      },
    },
  ],
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: {},
};

export default withPWAConfig(nextConfig);
