/**
 * The "what's new" feed: one item for each day entries were added or reviewed,
 * from the same git history as the "Reviewed" dates. By the day, because a
 * round of work touches dozens of entries, and a feed reader should show it
 * once. Pure functions; routes/feed.ts serves the result.
 */

import type { ReviewEvent } from './data';
import { absoluteUrl, SITE_NAME } from './site';

/** The page of a database file ("database/pixels/ws2812.yaml") */
export interface FeedPage {
  name: string;
  /** Site path */
  path: string;
  /** The category's name, or "Protocols" */
  section: string;
}

export interface FeedDay {
  /** YYYY-MM-DD where the list is kept, so an evening's work is one day */
  day: string;
  /** ISO time of the day's last change */
  updated: string;
  added: FeedPage[];
  reviewed: FeedPage[];
}

const dayOf = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const byName = (a: FeedPage, b: FeedPage) =>
  a.name.localeCompare(b.name) || a.path.localeCompare(b.path);

/**
 * The newest `limit` days, newest first. A file that is no longer a page is
 * left out, and one that was added and then reviewed the same day is new.
 */
export function feedDays(
  events: ReviewEvent[],
  pages: Map<string, FeedPage>,
  limit = 30
): FeedDay[] {
  const days = new Map<string, { updated: string; added: Set<string>; all: Set<string> }>();
  for (const { path, time, added } of events) {
    if (!pages.has(path)) continue;
    const key = dayOf.format(new Date(time));
    let day = days.get(key);
    if (!day) days.set(key, (day = { updated: time, added: new Set(), all: new Set() }));
    if (Date.parse(time) > Date.parse(day.updated)) day.updated = time;
    day.all.add(path);
    if (added) day.added.add(path);
  }
  return [...days]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, limit)
    .map(([day, { updated, added, all }]) => {
      const list = (paths: string[]) => paths.map((path) => pages.get(path)!).sort(byName);
      return {
        day,
        updated,
        added: list([...added]),
        reviewed: list([...all].filter((path) => !added.has(path))),
      };
    });
}

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * "A", "A and B", "A, B, and C", "A, B, and 4 more". A big day is told by its
 * two biggest categories instead: "86 Controllers, 24 Fuses, and 143 more".
 */
function someNames(pages: FeedPage[]): string {
  const counts = new Map<string, number>();
  for (const { section } of pages) counts.set(section, (counts.get(section) ?? 0) + 1);
  const [first, second] = [...counts].sort(([, a], [, b]) => b - a);
  if (pages.length > 10 && second?.[1] > 1) {
    const rest = pages.length - first[1] - second[1];
    const two = [first, second].map(([section, count]) => `${count} ${section}`);
    return rest ? `${two.join(', ')}, and ${rest} more` : two.join(' and ');
  }
  const names = pages.map((page) => page.name);
  if (names.length <= 2) return names.join(' and ');
  const last = names.length === 3 ? names[2] : `${names.length - 2} more`;
  return `${names[0]}, ${names[1]}, and ${last}`;
}

export function dayTitle({ added, reviewed }: FeedDay): string {
  if (!added.length) return `Reviewed: ${someNames(reviewed)}`;
  return `New: ${someNames(added)}${reviewed.length ? `; ${reviewed.length} reviewed` : ''}`;
}

/** The day as HTML: its entries under the names of their categories */
function dayHtml({ added, reviewed }: FeedDay): string {
  const list = (title: string, pages: FeedPage[]) => {
    if (!pages.length) return '';
    const sections = new Map<string, string[]>();
    for (const { name, path, section } of pages) {
      const link = `<a href="${absoluteUrl(path)}">${escapeXml(name)}</a>`;
      sections.set(section, [...(sections.get(section) ?? []), link]);
    }
    const items = [...sections].map(
      ([section, links]) => `<li>${escapeXml(section)}: ${links.join(', ')}</li>`
    );
    return `<h2>${title}</h2><ul>${items.join('')}</ul>`;
  };
  return list('New', added) + list('Reviewed', reviewed);
}

/** An Atom feed (RFC 4287) */
export function feedXml(days: FeedDay[]): string {
  const entries = days.map(
    (day) => `  <entry>
    <id>tag:awesomeled.xyz,2026:new/${day.day}</id>
    <title>${escapeXml(dayTitle(day))}</title>
    <link rel="alternate" type="text/html" href="${absoluteUrl('/#home-recent-title')}"/>
    <updated>${day.updated}</updated>
    <content type="html">${escapeXml(dayHtml(day))}</content>
  </entry>
`
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-US">
  <id>${absoluteUrl('/')}</id>
  <title>${SITE_NAME}: what’s new</title>
  <subtitle>Daily summary of LEDs, controllers, and parts added or reviewed again.</subtitle>
  <link rel="alternate" type="text/html" href="${absoluteUrl('/')}"/>
  <link rel="self" type="application/atom+xml" href="${absoluteUrl('/feed.xml')}"/>
  <icon>${absoluteUrl('/icon.svg')}</icon>
  <author><name>${SITE_NAME}</name></author>
  <updated>${days[0].updated}</updated>
${entries.join('')}</feed>
`;
}
