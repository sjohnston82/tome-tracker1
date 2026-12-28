"use client";

import { useOnlineStatus } from "@/lib/hooks/useOnlineStatus";

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="bg-yellow-500 text-yellow-900 px-4 py-2 text-center text-sm">
      <span className="font-medium">You&apos;re offline.</span>
      <span> Some features are unavailable.</span>
    </div>
  );
}
