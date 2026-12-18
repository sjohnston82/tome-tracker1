import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const navigation = vi.hoisted(() => ({ pathname: '/library' }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));
import { HomeScreenNotice } from '@/components/layout/home-screen-notice';
let mode: { matches: boolean; addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn> };
const device = (userAgent = 'Mozilla/5.0 (iPhone)', standalone = false, platform = 'iPhone', maxTouchPoints = 1) => vi.stubGlobal('navigator', { userAgent, standalone, platform, maxTouchPoints });
beforeEach(() => {
  sessionStorage.clear(); navigation.pathname = '/library';
  device(); mode = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mode));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('home-screen installation reminder', () => {
  it.each(['Mozilla/5.0 (iPhone)', 'Mozilla/5.0 (Linux; Android 14)'])('guides mobile browser users without blocking their page: %s', userAgent => {
    device(userAgent); render(<><HomeScreenNotice /><button>Continue browsing</button></>);
    expect(screen.getByRole('complementary', { name: 'Home screen installation' })).toBeDefined();
    expect(screen.getByRole('link', { name: /How to install/ }).getAttribute('href')).toBe('/install');
    expect(screen.getByText(/designed to be installed and launched/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Continue browsing' })).toBeDefined();
  });
  it('hides for standalone Android and responds to display-mode changes', () => {
    device('Android'); mode.matches = true;
    const view = render(<HomeScreenNotice />);
    expect(screen.queryByRole('complementary')).toBeNull();
    mode.matches = false;
    const changed = mode.addEventListener.mock.calls[0][1];
    act(() => changed());
    expect(screen.getByRole('complementary')).toBeDefined();
    view.unmount(); expect(mode.removeEventListener).toHaveBeenCalledWith('change', changed);
  });
  it('hides for Apple home-screen launches even if display-mode does not match', () => {
    device('iPhone', true); render(<HomeScreenNotice />);
    expect(screen.queryByRole('complementary')).toBeNull();
  });
  it('recognizes iPad desktop-style user agents', () => {
    device('Mozilla/5.0 (Macintosh)', false, 'MacIntel', 5); render(<HomeScreenNotice />);
    expect(screen.getByRole('complementary')).toBeDefined();
  });
  it('does not show a mobile reminder on desktop or duplicate the guide page', () => {
    device('Mozilla/5.0 (Windows NT 10.0)', false, 'Win32', 0);
    const view = render(<HomeScreenNotice />); expect(screen.queryByRole('complementary')).toBeNull();
    view.unmount(); device(); navigation.pathname = '/install'; render(<HomeScreenNotice />);
    expect(screen.queryByRole('complementary')).toBeNull();
  });
  it('remembers dismissal for the browser session, without assuming the app is installed', () => {
    const view = render(<HomeScreenNotice />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss installation reminder' }));
    expect(screen.queryByRole('complementary')).toBeNull();
    view.unmount(); render(<HomeScreenNotice />);
    expect(screen.queryByRole('complementary')).toBeNull();
  });
  it('still works and dismisses when browser storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
    render(<HomeScreenNotice />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss installation reminder' }));
    expect(screen.queryByRole('complementary')).toBeNull();
  });
});
