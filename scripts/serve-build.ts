#!/usr/bin/env bun
/**
 * Serve the production build (build/client) the way Cloudflare Pages does:
 * `/controllers` answers with `controllers.html`, `/controllers/` redirects to
 * it (and `/x` to `/x/` where only `x/index.html` exists), unknown paths get
 * `404.html` with a 404 status, and `_headers` applies. Used by `bun run test:prod` to test what
 * actually ships — the dev server is not prerendered, so hydration problems
 * never show up there.
 *
 * With SITE_BASE set it serves a backup build the way GitHub Pages does: from
 * that folder, with a 404 for anything outside it, and without `_headers`.
 *
 *   bun scripts/serve-build.ts [dir]      # PORT=4173 by default
 */

import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, relative, resolve, sep } from 'node:path';
import { constants, createBrotliCompress } from 'node:zlib';
import { siteBase } from './site-base';

const root = resolve(process.argv[2] ?? 'build/client');
const port = Number(process.env.PORT) || 4173;
const base = siteBase();

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
};

if (!existsSync(join(root, 'index.html'))) {
  console.error(`No build found in ${root}. Run \`bun run build\` first.`);
  process.exit(1);
}

const realRoot = realpathSync.native(root);

/** Capitals count, as they do on the real host; Windows and macOS ignore them. */
function isFile(path: string): boolean {
  return (
    existsSync(path) &&
    statSync(path).isFile() &&
    realpathSync.native(path) === join(realRoot, relative(root, path))
  );
}

/** The rules in Cloudflare's _headers file: a path, then its indented headers. */
const headerRules: { path: RegExp; headers: [string, string][] }[] = [];
for (const line of readFileSync(join(root, '_headers'), 'utf-8').split(/\r?\n/)) {
  if (line.startsWith('/')) {
    const path = line
      .trim()
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace('*', '.*');
    headerRules.push({ path: new RegExp(`^${path}$`), headers: [] });
  } else if (/^\s+\S/.test(line)) {
    const [name, ...value] = line.trim().split(':');
    headerRules.at(-1)!.headers.push([name.toLowerCase(), value.join(':').trim()]);
  }
}

createServer((req, res) => {
  const { pathname, search } = new URL(req.url ?? '/', 'http://localhost');
  const inBase = pathname.startsWith(base);
  const path = inBase ? pathname.slice(base.length - 1) : pathname;
  const target = resolve(root, `.${normalize(decodeURIComponent(path))}`);
  // Never serve anything outside the build directory
  const inside = inBase && (target === root || target.startsWith(root + sep));

  let file: string | null = null;
  let redirect: string | null = null;
  if (inside) {
    const slash = pathname.endsWith('/');
    const bare = pathname.replace(/\/$/, '');
    if (isFile(target)) file = target;
    else if (slash && isFile(join(target, 'index.html'))) file = join(target, 'index.html');
    else if (isFile(`${target}.html`)) {
      if (slash) redirect = bare;
      else file = `${target}.html`;
    } else if (isFile(join(target, 'index.html'))) redirect = `${pathname}/`;
  }
  if (redirect) {
    res.writeHead(308, { location: redirect + search }).end();
    return;
  }
  let status = 200;
  if (!file) {
    status = 404;
    file = [join(root, '404.html'), join(root, '__spa-fallback.html')].find(isFile) ?? null;
  }
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  const headers: Record<string, string> = {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
    ...Object.fromEntries(
      (base === '/' ? headerRules : [])
        .filter((rule) => rule.path.test(pathname))
        .flatMap((rule) => rule.headers)
    ),
  };
  // Text goes out compressed, as it does from Cloudflare: `measure-speed` would
  // otherwise time a page several times its real size
  const compress =
    /^(?:text\/|application\/(?:json|xml|manifest))|svg/.test(headers['content-type']!) &&
    /\bbr\b/.test(String(req.headers['accept-encoding']));
  if (!compress) {
    res.writeHead(status, headers);
    createReadStream(file).pipe(res);
    return;
  }
  res.writeHead(status, { ...headers, 'content-encoding': 'br', vary: 'accept-encoding' });
  createReadStream(file)
    .pipe(createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }))
    .pipe(res);
}).listen(port, () => {
  console.log(`Serving ${root} at http://localhost:${port}`);
});
