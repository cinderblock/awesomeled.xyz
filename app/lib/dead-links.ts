/** One item of an entry's `dead_links` array (common.json#/definitions/dead_links) */
export interface DeadLink {
  url: string;
  archive?: string;
  notes?: string;
}

export type DeadLinks = ReadonlyMap<string, DeadLink>;

export function getDeadLinks(entry: object): DeadLinks {
  const map = new Map<string, DeadLink>();
  const list = 'dead_links' in entry && entry.dead_links;
  if (Array.isArray(list)) {
    for (const item of list as Partial<DeadLink>[]) {
      if (typeof item?.url === 'string') map.set(item.url, item as DeadLink);
    }
  }
  return map;
}

/**
 * Where a dead link's content still is: the copy the entry names, or the
 * newest Wayback Machine capture (their server redirects to it). Nothing for a
 * link that works.
 */
export function archivedCopy(deadLinks: DeadLinks, url: string): string | undefined {
  const dead = deadLinks.get(url);
  return dead && (dead.archive ?? `https://web.archive.org/web/${url}`);
}
