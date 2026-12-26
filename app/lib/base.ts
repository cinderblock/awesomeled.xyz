/**
 * Where on its host the site lives: '/' in production, a folder on the GitHub
 * Pages backup (SITE_BASE sets it for a build, see scripts/site-base.ts). React
 * Router adds it to every <Link> and navigation; a path the browser reads
 * itself, such as an image, a download or a fetch, goes through withBase().
 */

// Vite fills this in. Scripts and unit tests run without Vite, at the root.
const BASE = import.meta.env?.BASE_URL ?? '/';

/** A root-relative path ("/controllers.json") as this copy of the site serves it. */
export function withBase(path: string, base: string = BASE): string {
  return base + path.replace(/^\//, '');
}
