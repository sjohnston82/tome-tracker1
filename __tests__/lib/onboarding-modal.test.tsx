import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { OnboardingModal } from '@/components/onboarding/onboarding-modal';
const key = 'library-onboarding-complete';
beforeEach(() => localStorage.removeItem(key));
afterEach(() => { cleanup(); localStorage.removeItem(key); });
describe('new-user installation guidance', () => {
  it('puts installation immediately after welcome and keeps scan and offline guidance before completion', async () => {
    render(<OnboardingModal />); await screen.findByRole('heading', { name: /Welcome to Tome Tracker/ });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog', { name: 'Make it a home-screen app' })).toBeDefined();
    expect(screen.getByText('Step 2 of 4')).toBeDefined();
    expect(within(screen.getByRole('region', { name: 'Install on iPhone or iPad' })).getByText('Add to Home Screen')).toBeDefined();
    expect(within(screen.getByRole('region', { name: 'Install on Android' })).getByText('Install app')).toBeDefined();
    const guide = screen.getByRole('link', { name: /See the full installation guide/ });
    expect(guide.getAttribute('href')).toBe('/install'); expect(guide.getAttribute('target')).toBe('_blank');
    expect(screen.getByText('Settings → Home screen app')).toBeDefined(); expect(localStorage.getItem(key)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' })); expect(screen.getByRole('heading', { name: 'Scan Books Instantly' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Next' })); expect(screen.getByRole('heading', { name: 'Works Offline (for viewing)' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Get Started' })); expect(screen.queryByRole('dialog')).toBeNull(); expect(localStorage.getItem(key)).toBe('true');
  });
  it('keeps the tutorial optional and respects completed onboarding', async () => {
    const { unmount } = render(<OnboardingModal />); await screen.findByRole('heading', { name: /Welcome/ });
    fireEvent.click(screen.getByRole('button', { name: 'Next' })); fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull(); unmount(); render(<OnboardingModal />); expect(screen.queryByRole('dialog')).toBeNull();
  });
});
