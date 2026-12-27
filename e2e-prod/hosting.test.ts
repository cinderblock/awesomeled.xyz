import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

// How the build is laid out for the static hosts that serve it. The rules in
// _headers are Cloudflare's to apply; scripts/serve-build.ts follows the same
// file so what they say can be tested here.

const CLIENT = 'build/client';

test.describe('addresses', () => {
  test('every address in the sitemap is a page, not a redirect to one', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    const paths = [...xml.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(400);
    // Pages serves /x from x.html as is, but sends /x to /x/ when it finds x/index.html
    const missing = paths.filter((path) => path !== '/' && !existsSync(`${CLIENT}${path}.html`));
    expect(missing).toEqual([]);
    const folders = readdirSync(CLIENT, { recursive: true, encoding: 'utf-8' });
    expect(folders.filter((file) => /[\\/]index\.html$/.test(file))).toEqual([]);

    for (const path of ['/controllers', '/controllers/falcon-f16v5', '/designer', '/search']) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
    }
  });

  test('old links with a trailing slash still land on the page', async ({ page }) => {
    for (const path of ['/controllers/', '/controllers/falcon-f16v5/']) {
      await page.goto(`${path}?q=x`);
      await expect(page).toHaveURL(`${path.slice(0, -1)}?q=x`);
      await expect(page.locator('html[data-hydrated]')).toBeAttached();
      await expect(page.locator('h1')).toContainText(/Controllers|Falcon F16V5/);
    }
  });

  test('renamed entries redirect to a page in one step', () => {
    const rules = readFileSync(join(CLIENT, '_redirects'), 'utf-8')
      .split(/\r?\n/)
      .filter((line) => line.startsWith('/'))
      .map((line) => line.split(/\s+/));
    expect(rules.length).toBeGreaterThan(0);
    for (const [from, to] of rules) {
      expect(existsSync(`${CLIENT}${to}.html`), `${from} leads to ${to}`).toBe(true);
      expect(existsSync(`${CLIENT}${from.replace(/\/$/, '')}.html`), from).toBe(false);
    }
  });
});

test('pages may load only what is ours', async ({ request }) => {
  // That nothing on a page breaks this shows in prerendered.test.ts and the
  // main suite: a blocked file is an error in the console.
  const policy = (await request.get('/controllers')).headers()['content-security-policy'] ?? '';
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("object-src 'none'");
});

test('browsers are told to stay on HTTPS', async ({ request }) => {
  const headers = (await request.get('/controllers')).headers();
  expect(headers['strict-transport-security']).toBe('max-age=31536000');
});

test.describe('caching and compression', () => {
  test('only files named after their content are cached for good', async ({ request }) => {
    const assets = readdirSync(join(CLIENT, 'assets'));
    expect(assets.length).toBeGreaterThan(20);
    expect(assets.filter((name) => !/-[\w-]{8}\.(\w+\.)?\w+$/.test(name))).toEqual([]);

    const cacheControl = async (path: string) =>
      (await request.get(path)).headers()['cache-control'] ?? '';
    expect(await cacheControl(`/assets/${assets[0]}`)).toBe('public, max-age=31536000, immutable');
    for (const path of ['/', '/controllers', '/controllers.data', '/icon.svg', '/og/site.jpg']) {
      expect(await cacheControl(path), path).not.toContain('immutable');
    }
    // The one rule that hands out a long lifetime is the one for /assets/
    const rules = readFileSync(join(CLIENT, '_headers'), 'utf-8');
    expect(rules.match(/^\/.*$(?=\r?\n +Cache-Control)/gm)).toEqual(['/assets/*']);
  });

  test('page data has a type Cloudflare compresses, and pages load from it', async ({ page }) => {
    await page.goto('/about');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    const data = page.waitForResponse((response) => response.url().includes('/controllers.data'));
    await page.getByRole('navigation', { name: 'Categories' }).getByText('Controllers').click();
    expect((await data).headers()['content-type']).toBe('text/x-script; charset=utf-8');
    await expect(page.locator('h1')).toHaveText('Controllers');
    await expect(page.locator('.data-table-container tbody tr[data-row-id]').first()).toBeVisible();
  });
});
