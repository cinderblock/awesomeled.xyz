import { describe, expect, test } from 'bun:test';
import { reviewEvents } from '../../app/lib/data';
import { dayTitle, feedDays, feedXml, type FeedPage } from '../../app/lib/feed';

const page = (name: string, path: string, section = 'Pixels'): FeedPage => ({
  name,
  path,
  section,
});
const pages = new Map([
  ['database/pixels/a.yaml', page('A <1> & "co"', '/pixels/a')],
  ['database/pixels/b.yaml', page('B', '/pixels/b')],
  ['database/controllers/c.yaml', page('C', '/controllers/c', 'Controllers')],
  ['database/controllers/d.yaml', page('D', '/controllers/d', 'Controllers')],
]);
const event = (file: string, time: string, added = false) => ({
  path: `database/${file}.yaml`,
  time,
  added,
});

describe('reviewEvents', () => {
  test('every reviewing commit counts, under the name the file has today', () => {
    const hash = (n: number) => String(n).repeat(40);
    const log = [
      `${hash(4)} 2026-11-18T12:00:00-08:00 `,
      '',
      'M\tdatabase/pixels/b.yaml',
      `${hash(3)} 2026-11-17T12:00:00-08:00 a rename`,
      '',
      'R100\tdatabase/pixels/a.yaml\tdatabase/pixels/b.yaml',
      `${hash(2)} 2026-11-16T12:00:00-08:00 `,
      '',
      'M\tdatabase/pixels/a.yaml',
      `${hash(1)} 2026-11-15T12:00:00-08:00 `,
      '',
      'A\tdatabase/pixels/a.yaml',
    ].join('\n');
    expect(reviewEvents(log, new Set([hash(2)]))).toEqual([
      event('pixels/b', '2026-11-18T12:00:00-08:00'),
      event('pixels/b', '2026-11-15T12:00:00-08:00', true),
    ]);
  });
});

describe('feedDays', () => {
  test('one item a day, newest first, and a new entry is not also a reviewed one', () => {
    const days = feedDays(
      [
        event('pixels/b', '2026-12-02T09:00:00-08:00'),
        event('pixels/a', '2026-12-01T18:00:00-08:00'),
        event('controllers/c', '2026-12-01T12:00:00-08:00'),
        event('pixels/a', '2026-12-01T08:00:00-08:00', true),
        event('pixels/gone', '2026-11-30T08:00:00-08:00', true),
      ],
      pages
    );
    expect(days.map((d) => d.day)).toEqual(['2026-12-02', '2026-12-01']);
    expect(days[1].updated).toBe('2026-12-01T18:00:00-08:00');
    expect(days[1].added.map((p) => p.path)).toEqual(['/pixels/a']);
    expect(days[1].reviewed.map((p) => p.path)).toEqual(['/controllers/c']);
  });

  test('days are Pacific, wherever the commit was made', () => {
    const [day] = feedDays([event('pixels/b', '2026-12-02T07:30:00Z')], pages);
    expect(day.day).toBe('2026-12-01');
  });

  test('keeps the newest days', () => {
    const events = ['03', '02', '01'].map((d) => event('pixels/b', `2026-12-${d}T12:00:00-08:00`));
    expect(feedDays(events, pages, 2).map((d) => d.day)).toEqual(['2026-12-03', '2026-12-02']);
  });
});

describe('the feed', () => {
  const all = ['pixels/a', 'pixels/b', 'controllers/c', 'controllers/d'];
  const day = (files: string[], added = true) =>
    feedDays(
      files.map((file) => event(file, '2026-12-01T12:00:00-08:00', added)),
      pages
    )[0];

  test('titles name a few entries', () => {
    expect(dayTitle(day(all.slice(1, 2)))).toBe('New: B');
    expect(dayTitle(day(all.slice(1, 3)))).toBe('New: B and C');
    expect(dayTitle(day(all.slice(1), false))).toBe('Reviewed: B, C, and D');
    expect(dayTitle(day(all))).toBe('New: A <1> & "co", B, and 2 more');
    const { added } = day(all.slice(1, 2));
    const { reviewed } = day(all.slice(2), false);
    expect(dayTitle({ day: '2026-12-01', updated: '', added, reviewed })).toBe(
      'New: B; 2 reviewed'
    );
  });

  test('the title of a big day counts its two biggest categories', () => {
    const many = (count: number, section: string) =>
      Array.from({ length: count }, (_, i) => page(`${section} ${i}`, `/${section}/${i}`, section));
    const title = (...added: FeedPage[][]) =>
      dayTitle({ day: '2026-12-01', updated: '', added: added.flat(), reviewed: [] });
    expect(title(many(4, 'Fuses'), many(9, 'Pixels'), many(1, 'Wire'))).toBe(
      'New: 9 Pixels, 4 Fuses, and 1 more'
    );
    expect(title(many(4, 'Fuses'), many(9, 'Pixels'))).toBe('New: 9 Pixels and 4 Fuses');
    expect(title(many(12, 'Pixels'))).toBe('New: Pixels 0, Pixels 1, and 10 more');
  });

  test('names are escaped once for the title and twice inside the HTML', () => {
    const xml = feedXml([day(['pixels/a'])]);
    expect(xml).toContain('<title>New: A &lt;1&gt; &amp; &quot;co&quot;</title>');
    expect(xml).toContain('&gt;A &amp;lt;1&amp;gt; &amp;amp; &amp;quot;co&amp;quot;&lt;/a&gt;');
    expect(xml).toContain('<id>tag:awesomeled.xyz,2026:new/2026-12-01</id>');
  });
});
