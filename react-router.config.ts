import type { Config } from '@react-router/dev/config';
import { copyFile, mkdir, readdir, rename, rm, rmdir } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { getAllRoutes } from './app/lib/data';
import { siteBase } from './scripts/site-base';

/** rmdir refuses a folder with something in it, which is what we want. */
function ignoreNotEmpty(error: NodeJS.ErrnoException) {
  if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') throw error;
}

/**
 * Prerendering puts pages under the site's folder (awesomeled.xyz/pixels/...)
 * and leaves the assets beside it. The host serves that folder from the top of
 * the build, so everything belongs there.
 */
async function liftOutOfFolder(client: string, folder: string) {
  const files = await readdir(folder, { recursive: true, withFileTypes: true });
  for (const file of files.filter((f) => f.isFile())) {
    const from = join(file.parentPath, file.name);
    const to = join(client, relative(folder, from));
    await mkdir(dirname(to), { recursive: true });
    await rename(from, to);
  }
  await rm(folder, { recursive: true });
}

export default {
  ssr: false,
  basename: siteBase(),
  // Pre-render routes for static site generation
  // This generates static HTML files for each route
  async prerender() {
    // Get all routes from the database
    const routes = getAllRoutes();
    console.log(`Pre-rendering ${routes.length} routes...`);
    return routes;
  },
  // Static hosts (Cloudflare Pages, GitHub Pages) answer an unknown path with
  // /404.html and a real 404 status when that file exists. Without it,
  // Cloudflare Pages serves the home page with a 200, and the app then fails
  // on a missing data file instead of showing its not-found page. The SPA
  // fallback shell is the right 404 document: it boots the router at whatever
  // URL was asked for, and the router renders the not-found page.
  async buildEnd({ reactRouterConfig }) {
    const client = join(reactRouterConfig.buildDirectory, 'client');
    const base = siteBase();
    if (base !== '/') {
      // With every page in the folder, React Router finds no index.html at the
      // top, takes the site for a single page and names the fallback that.
      await rename(join(client, 'index.html'), join(client, '__spa-fallback.html'));
      await liftOutOfFolder(client, join(client, base));
    }
    await copyFile(join(client, '__spa-fallback.html'), join(client, '404.html'));

    // Every prerendered path also gets a `.data` file, which the app fetches
    // when it navigates to a page. Nothing navigates to a link-preview image,
    // the sitemap, robots.txt or the feed (their readers fetch the files), and an
    // image's `.data` is the picture again at two and a half times the size:
    // 600 of them were 40 MB of upload for nothing.
    const unused = ['sitemap.xml', 'robots.txt', 'feed.xml'].map((f) => join(client, `${f}.data`));
    for (const file of await readdir(join(client, 'og'), { recursive: true })) {
      if (file.endsWith('.jpg.data')) unused.push(join(client, 'og', file));
    }
    await Promise.all(unused.map((file) => rm(file, { force: true })));

    // Prerendering writes /pixels as pixels/index.html, which static hosts
    // serve at /pixels/ after redirecting /pixels there. Every link, the
    // sitemap and the canonical tags say /pixels, so each visit from outside
    // paid for that redirect. As pixels.html the page is served at /pixels
    // itself, and Cloudflare Pages sends the old /pixels/ to it. GitHub Pages
    // has no such redirect: there /pixels/ would be a 404, while the folder's
    // index.html answers both.
    if (base !== '/') return;
    const pages = (await readdir(client, { recursive: true, withFileTypes: true })).filter(
      (file) => file.isFile() && file.name === 'index.html' && file.parentPath !== client
    );
    await Promise.all(
      pages.map((page) => rename(join(page.parentPath, page.name), `${page.parentPath}.html`))
    );
    // An entry's folder held only its page; a category's still has its entries
    await Promise.all(pages.map((page) => rmdir(page.parentPath).catch(ignoreNotEmpty)));
  },
} satisfies Config;
