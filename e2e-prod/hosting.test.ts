import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

// How the build is laid out for the static hosts that serve it. The rules in
// _headers are Cloudflare's to apply; scripts/serve-build.ts follows the same
// file so what they say can be tested here.

const CLIENT = 'build/client';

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
