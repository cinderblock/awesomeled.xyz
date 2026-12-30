import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { hydrationDone, useHydrated } from '~/hooks/useHydrated';
import { isTyping } from '~/lib/keyboard';
import { Header } from './Header';
import { Footer } from './Footer';
import { CategoryNav } from './CategoryNav';
import { CompareTray } from '../compare/CompareTray';
import { SearchPalette } from '../search/SearchPalette';
import { PixelScrollbar } from '../ui/PixelScrollbar';
import { SharedIconDrawings } from '../ui/SharedIcon';
import { Toaster } from '../ui/Toaster';
import { TooltipProvider } from '../ui/Tooltip';

interface LayoutProps {
  children: ReactNode;
}

/**
 * A click on a link swaps the page without loading one, so the browser neither
 * moves the focus nor says that anything happened. Focusing the new page's
 * heading does both: a screen reader reads it, and Tab goes on from there.
 */
function useFocusNewPage() {
  const { pathname } = useLocation();
  const shownRef = useRef(pathname);
  useEffect(() => {
    // The first page is the browser's business, and a changed query string
    // (a filter, a design) is still the same page
    if (shownRef.current === pathname) return;
    shownRef.current = pathname;
    const main = document.getElementById('main-content');
    // The new page put the focus in a box of its own
    if (main?.contains(document.activeElement) && isTyping(document.activeElement)) return;
    const target = main?.querySelector<HTMLElement>('h1') ?? main;
    if (!target) return;
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    // From entry to entry it is the same heading with a new text, and focusing
    // what has the focus already says nothing
    target.blur();
    // Where to scroll is up to <ScrollRestoration>
    target.focus({ preventScroll: true });
  }, [pathname]);
}

/**
 * On a phone, the first page someone opens is laid out as it is scrolled to
 * (styles/layout.css, "First page"). That stops with the next page: going back
 * to a place far down a list only works when everything above it has its size.
 */
function useFirstPage() {
  const { pathname } = useLocation();
  const firstRef = useRef(pathname);
  // Before <ScrollRestoration> scrolls, which it does in a layout effect too
  useLayoutEffect(() => {
    if (firstRef.current !== pathname) delete document.documentElement.dataset.firstPage;
  }, [pathname]);
}

export function Layout({ children }: LayoutProps) {
  // Add class to html element to hide native scrollbar
  useEffect(() => {
    document.documentElement.classList.add('has-pixel-scrollbar');
    return () => {
      document.documentElement.classList.remove('has-pixel-scrollbar');
    };
  }, []);

  useFocusNewPage();
  useFirstPage();

  // The page is prerendered, so it looks ready before it is. Mark the moment
  // React has taken over AND applied what the prerender could not know (the
  // query string, this device's preferences): `hydrated` turns true in the
  // render after hydration, the same one that applies them. End-to-end tests
  // wait for the marker; CSS reveals URL-dependent content on it.
  const hydrated = useHydrated();
  useEffect(() => {
    if (!hydrated) return;
    hydrationDone();
    document.documentElement.dataset.hydrated = '';
    // Set by the inline script in root.tsx when the URL carries state
    delete document.documentElement.dataset.urlState;
  }, [hydrated]);

  // An iPhone sends no click for a tap on plain page unless something there
  // listens for one, and Radix closes menus and popovers on that click
  useEffect(() => {
    const root = document.documentElement;
    const noop = () => {};
    root.addEventListener('click', noop);
    return () => root.removeEventListener('click', noop);
  }, []);

  return (
    <TooltipProvider>
      <SharedIconDrawings />
      <div className="layout-wrapper">
        {/* First stop for the Tab key: past the header and the twelve category
            tabs, straight to the page. Focus is moved by hand so the address
            does not grow a #fragment that would then be copied into shared links. */}
        <a
          className="skip-link"
          href="#main-content"
          onClick={(event) => {
            event.preventDefault();
            const main = document.getElementById('main-content');
            main?.focus();
            main?.scrollIntoView();
          }}
        >
          Skip to content
        </a>
        <Header />
        <CategoryNav />
        <main id="main-content" tabIndex={-1} className="layout-main">
          {children}
        </main>
        <Footer />
        <PixelScrollbar position="right" pixelSpacing={20} />
        <CompareTray />
        <SearchPalette />
        <Toaster />
      </div>
    </TooltipProvider>
  );
}
