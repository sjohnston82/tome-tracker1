"use client";

import { useOnboarding } from "@/lib/hooks/useOnboarding";
import { Button } from "@/components/ui/button";
import Link from 'next/link';
import { useLayoutEffect, useRef } from 'react';

const STEPS: { title: string; content: string; image: string; installation?: boolean }[] = [
  {
    title: "Welcome to Tome Tracker! 📚",
    content: "Keep track of your book collection and never buy duplicates again.",
    image: "📱",
  },
  {
    title: "Make it a home-screen app",
    content: "Tome Tracker is meant to be installed and opened from your home screen, like an app. No app-store download is needed.",
    image: "📲",
    installation: true,
  },
  {
    title: "Scan Books Instantly",
    content:
      "Use your camera to scan book barcodes. The app will automatically look up the book and add it to your library.",
    image: "📷",
  },
  {
    title: "Works Offline (for viewing)",
    content:
      "Your library is cached on your device. You can browse and search your collection even without internet. Adding new books requires a connection.",
    image: "📡",
  },
];

export function OnboardingModal() {
  const { showOnboarding, step, nextStep, completeOnboarding } = useOnboarding();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!showOnboarding || !panel) return;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (typeof panel.showModal === 'function') panel.showModal(); else panel.setAttribute('open', '');
    heading.current?.focus();
    return () => {
      if (typeof panel.close === 'function' && panel.open) panel.close(); else panel.removeAttribute('open');
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [showOnboarding]);
  useLayoutEffect(() => { if (showOnboarding) heading.current?.focus(); }, [step, showOnboarding]);

  if (!showOnboarding) return null;

  const activeStep = Math.min(step, STEPS.length - 1);
  const currentStep = STEPS[activeStep];
  const isLastStep = activeStep === STEPS.length - 1;

  return (
    <dialog ref={dialog} aria-modal="true" aria-labelledby="onboarding-title" className="onboarding-dialog" onCancel={event => { event.preventDefault(); completeOnboarding(); }}>
      <div className="onboarding-panel bg-white dark:bg-gray-800 rounded-2xl p-6 sm:p-8 max-w-md w-full text-center">
        <div className="text-6xl mb-6" aria-hidden="true">{currentStep.installation ? <img src="/icons/tome-icon-v2-192.png" width={72} height={72} alt="" className="mx-auto rounded-2xl" /> : currentStep.image}</div>

        <h2 ref={heading} tabIndex={-1} id="onboarding-title" className="text-2xl font-bold mb-4">{currentStep.title}</h2>

        <p className="text-gray-600 dark:text-gray-400 mb-6">{currentStep.content}</p>
        {currentStep.installation && <div className="onboarding-install space-y-3 mb-6">
          <section aria-label="Install on iPhone or iPad"><h3>iPhone &amp; iPad · Safari</h3><p>Tap <strong>Share</strong> → <strong>Add to Home Screen</strong> → <strong>Add</strong>. If shown, enable <strong>Open as Web App</strong>.</p></section>
          <section aria-label="Install on Android"><h3>Android · Chrome</h3><p>Open the <strong>⋮ menu</strong> and choose <strong>Install</strong>, <strong>Install app</strong>, or <strong>Add to Home screen</strong>. Menu wording varies by version.</p></section>
          <p className="onboarding-install-note">Then open the <strong>Tome Tracker</strong> icon. Sign in with the same account if asked. Already using the home-screen app? You’re all set.</p>
          <Link href="/install" target="_blank" rel="noopener noreferrer" className="onboarding-install-link">See the full installation guide <span className="sr-only">in a new tab</span>↗</Link>
          <p className="onboarding-install-note">You can find these instructions again in <strong>Settings → Home screen app</strong>.</p>
        </div>}

        <div className="flex justify-center gap-2 mb-6">
          {STEPS.map((_, index) => (
            <div
              key={index}
              className={`w-2 h-2 rounded-full ${
                index === activeStep ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"
              }`}
            />
          ))}
        </div>
        <p className="text-xs text-gray-500 mb-4">Step {activeStep + 1} of {STEPS.length}</p>

        <div className="flex gap-3 justify-center">
          {!isLastStep ? (
            <>
              <Button variant="ghost" onClick={completeOnboarding}>
                Skip
              </Button>
              <Button onClick={nextStep}>Next</Button>
            </>
          ) : (
            <Button onClick={completeOnboarding} className="px-8">
              Get Started
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
