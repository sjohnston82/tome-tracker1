import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
const navigation = vi.hoisted(() => ({ pathname: '/library' }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));
import { RouteScroll } from '@/components/layout/route-scroll';
beforeEach(() => { navigation.pathname = '/library'; window.history.replaceState({}, '', '/library'); vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe('shared page entry scrolling', () => {
  it('starts fresh navigation at the document top so sticky navigation cannot obscure controls', () => {
    const view = render(<RouteScroll />);
    expect(window.scrollTo).not.toHaveBeenCalled();
    navigation.pathname = '/series'; window.history.pushState({}, '', '/series'); view.rerender(<RouteScroll />);
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' });
    navigation.pathname = '/library/import'; window.history.pushState({}, '', navigation.pathname); view.rerender(<RouteScroll />);
    expect(window.scrollTo).toHaveBeenCalledTimes(2);
  });
  it('leaves back/forward scroll restoration alone, then resets a later fresh navigation', () => {
    const view = render(<RouteScroll />);
    navigation.pathname = '/series'; window.history.pushState({}, '', '/series'); view.rerender(<RouteScroll />);
    vi.mocked(window.scrollTo).mockClear();
    window.history.replaceState({}, '', '/library'); window.dispatchEvent(new PopStateEvent('popstate')); navigation.pathname = '/library'; view.rerender(<RouteScroll />);
    expect(window.scrollTo).not.toHaveBeenCalled();
    window.history.replaceState({}, '', '/series'); window.dispatchEvent(new PopStateEvent('popstate')); navigation.pathname = '/series'; view.rerender(<RouteScroll />);
    expect(window.scrollTo).not.toHaveBeenCalled();
    navigation.pathname = '/settings'; window.history.pushState({}, '', navigation.pathname); view.rerender(<RouteScroll />);
    expect(window.scrollTo).toHaveBeenCalledOnce();
  });
  it('preserves explicit anchors and same-page interactions', () => {
    const view = render(<RouteScroll />);
    navigation.pathname = '/install'; window.history.pushState({}, '', '/install#android'); view.rerender(<RouteScroll />);
    expect(window.scrollTo).not.toHaveBeenCalled();
    window.history.pushState({}, '', '/install?guide=android'); view.rerender(<RouteScroll />);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
  it('does not mistake a same-path history event for the next fresh page navigation', () => {
    const view = render(<RouteScroll />);
    window.dispatchEvent(new PopStateEvent('popstate'));
    navigation.pathname = '/wishlist'; window.history.pushState({}, '', '/wishlist'); view.rerender(<RouteScroll />);
    expect(window.scrollTo).toHaveBeenCalledOnce();
  });
});
