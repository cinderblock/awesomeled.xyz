import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from 'react-router';

import type { Route } from './+types/root';
import './app.css';
import interLatin from './fonts/inter-latin.woff2?url';
import { RainbowProvider } from '~/context/RainbowContext';
import { Layout as AppLayout } from '~/components/layout/Layout';
import { NotFound } from '~/components/search/NotFound';
import { withBase } from '~/lib/base';
import { pageTitle } from '~/lib/meta';
import { SITE_NAME } from '~/lib/site';

export const links: Route.LinksFunction = () => [
  { rel: 'icon', href: withBase('/favicon.ico'), sizes: '48x48' },
  { rel: 'icon', href: withBase('/icon.svg'), type: 'image/svg+xml' },
  { rel: 'apple-touch-icon', href: withBase('/apple-touch-icon.png'), sizes: '180x180' },
  { rel: 'manifest', href: withBase('/site.webmanifest') },
  // How a feed reader finds the feed from the address of any page
  {
    rel: 'alternate',
    type: 'application/atom+xml',
    title: `${SITE_NAME}: what’s new`,
    href: withBase('/feed.xml'),
  },
  // The one font file every page needs, fetched alongside the stylesheet
  // instead of after it (styles/fonts.css has the rest, loaded on demand).
  // Fonts are always fetched in CORS mode, so the preload must say so too.
  { rel: 'preload', href: interLatin, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
];

// Inline script to prevent a flash of the wrong theme or table layout on
// load: it runs before first paint and before React, so it applies the
// per-device preferences the prerendered HTML could not know about.
// Keys match lib/prefs.ts (values there are JSON-encoded).
const themeScript = `
(function() {
  var root = document.documentElement;
  var theme = localStorage.getItem('theme');
  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  var isDark = theme === 'dark' || (theme === 'system' && prefersDark) || (!theme && prefersDark);
  root.classList.add(isDark ? 'dark' : 'light');
  // Keys started with 'awesomeledlist_' until the site was renamed. Carry a
  // returning visitor's settings over. Remove after 2027-12-30.
  try {
    Object.keys(localStorage).forEach(function (key) {
      var oldPrefix = 'awesomeledlist_';
      if (key.indexOf(oldPrefix) !== 0) return;
      var renamed = 'awesomeled_' + key.slice(oldPrefix.length);
      if (localStorage.getItem(renamed) === null) {
        localStorage.setItem(renamed, localStorage.getItem(key));
      }
      localStorage.removeItem(key);
    });
  } catch (e) {}
  function pref(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  // Same query as hooks/useNarrowScreen.ts
  var narrow = window.matchMedia('(max-width: 640px)').matches;
  var view = pref('awesomeled_table_view');
  var cards = view === 'cards' || (view !== 'table' && narrow);
  root.dataset.tableLayout = cards ? 'cards' : 'table';
  // Dense rows and full cards, but the other way around on a phone (hooks/useDensity.ts)
  var density = pref('awesomeled_density');
  root.dataset.density =
    density === 'compact' || density === 'comfortable'
      ? density
      : narrow === cards ? 'compact' : 'comfortable';
  // A page opened on a phone is laid out as it is scrolled to (styles/layout.css,
  // "First page"). Not one that opens part-way down: a reload, the back button,
  // or a link to a section, which need the size of everything above.
  var visit = performance.getEntriesByType('navigation')[0];
  if (narrow && !location.hash && visit && visit.type === 'navigate') root.dataset.firstPage = '';
  // A URL with a query string shows different content than the prerendered
  // HTML (filtered tables, a comparison, search results). Mark the page so
  // CSS can hold that content back until React applies the URL.
  if (location.search.length > 1) root.dataset.urlState = 'pending';
})();
`;

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#171717" media="(prefers-color-scheme: dark)" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <RainbowProvider>
      <AppLayout>
        <Outlet />
      </AppLayout>
    </RainbowProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = 'Oops!';
  let details = 'An unexpected error occurred.';
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? '404' : 'Error';
    details =
      error.status === 404 ? 'The requested page could not be found.' : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  // A missing page gets search suggestions instead of a dead end
  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <RainbowProvider>
        <AppLayout>
          <title>{pageTitle('Page not found')}</title>
          <meta name="robots" content="noindex" />
          <NotFound />
        </AppLayout>
      </RainbowProvider>
    );
  }

  return (
    <RainbowProvider>
      <AppLayout>
        <div className="container page-section">
          <div className="error-page">
            <h1 className="error-title">{message}</h1>
            <p className="error-message">{details}</p>
            {stack && (
              <pre className="error-stack">
                <code>{stack}</code>
              </pre>
            )}
          </div>
        </div>
      </AppLayout>
    </RainbowProvider>
  );
}
