import { expect, test } from 'bun:test';
import { archivedCopy, getDeadLinks } from '../../app/lib/dead-links';

test('archivedCopy finds where a dead link still is', () => {
  const dead = getDeadLinks({
    dead_links: [
      { url: 'https://a.example/1', archive: 'https://archive.example/1' },
      { url: 'https://a.example/2' },
    ],
  });
  expect(archivedCopy(dead, 'https://a.example/1')).toBe('https://archive.example/1');
  expect(archivedCopy(dead, 'https://a.example/2')).toBe(
    'https://web.archive.org/web/https://a.example/2'
  );
  expect(archivedCopy(dead, 'https://a.example/3')).toBeUndefined();
  expect(getDeadLinks({}).size).toBe(0);
});
