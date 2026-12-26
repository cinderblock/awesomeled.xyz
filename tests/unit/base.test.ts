import { afterEach, describe, expect, test } from 'bun:test';
import { withBase } from '../../app/lib/base';
import { siteBase } from '../../scripts/site-base';

describe('the folder the site is served from', () => {
  const before = process.env.SITE_BASE;
  afterEach(() => {
    if (before === undefined) delete process.env.SITE_BASE;
    else process.env.SITE_BASE = before;
  });

  test('a path stays as it is at the root, and gains the folder elsewhere', () => {
    expect(withBase('/controllers.json')).toBe('/controllers.json');
    expect(withBase('/', '/awesomeled.xyz/')).toBe('/awesomeled.xyz/');
    expect(withBase('/icon.svg', '/awesomeled.xyz/')).toBe('/awesomeled.xyz/icon.svg');
  });

  test('a build refuses a folder without its slashes', () => {
    delete process.env.SITE_BASE;
    expect(siteBase()).toBe('/');
    process.env.SITE_BASE = '/awesomeled.xyz/';
    expect(siteBase()).toBe('/awesomeled.xyz/');
    for (const bad of ['', 'awesomeled.xyz', '/awesomeled.xyz', '//', 'https://x.example/']) {
      process.env.SITE_BASE = bad;
      expect(() => siteBase()).toThrow('SITE_BASE');
    }
  });
});
