import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { siteBase } from '../scripts/site-base';

// The backup copy on GitHub Pages lives in a folder, so a path that forgets
// the folder leads out of the site. Run `SITE_BASE=/awesomeled.xyz/ bun run
// build` first; scripts/serve-build.ts then serves it as GitHub Pages does.

const CLIENT = 'build/client';
const BASE = siteBase();

/** Everything that went wrong on a page: errors, and requests that failed or left the folder. */
function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(msg.text());
  });
  page.on('response', (response) => {
    const { hostname, pathname } = new URL(response.url());
    if (hostname !== 'localhost') return;
    if (response.status() >= 400) problems.push(`${response.status()} ${pathname}`);
    if (!pathname.startsWith(BASE)) problems.push(`outside the folder: ${pathname}`);
  });
  return problems;
}

async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await page.waitForLoadState('networkidle');
}

test('this is a backup build', () => {
  expect(BASE).not.toBe('/');
});

test('every link, image, and file a page names is in the folder and exists', async ({
  request,
}) => {
  const pages = readdirSync(CLIENT, { recursive: true, encoding: 'utf-8' }).filter((file) =>
    file.endsWith('.html')
  );
  expect(pages.length).toBeGreaterThan(400);
  // Each address, with one page that names it to say where a bad one comes from
  const named = new Map<string, string>();
  for (const file of pages) {
    const html = readFileSync(join(CLIENT, file), 'utf-8');
    for (const [, name, value] of html.matchAll(/\s(href|src|srcset|action)="(\/[^"]*)"/gi)) {
      for (const part of name.toLowerCase() === 'srcset' ? value.split(', ') : [value]) {
        const path = part.split(' ')[0].replace(/[?#].*$/, '');
        if (!named.has(path)) named.set(path, file);
      }
    }
  }
  expect(named.size).toBeGreaterThan(1000);
  expect([...named].filter(([path]) => !path.startsWith(BASE))).toEqual([]);

  const queue = [...named];
  const missing: string[] = [];
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let next = queue.pop(); next; next = queue.pop()) {
        const [path, file] = next;
        const response = await request.head(path);
        if (!response.ok()) missing.push(`${response.status()} ${path} (in ${file})`);
      }
    })
  );
  expect(missing).toEqual([]);
});

for (const path of [
  '',
  'about',
  'protocols',
  'controllers',
  'controllers/falcon-f16v5',
  'fuses',
  'system-overview',
  'search?q=falcon',
  'designer?p=ws2812&x=8&n=500&c=falcon-f16v5&g=xlights',
  'compare?e=controllers/falcon-f16v5,controllers/pixlite-16-mk2-eco',
]) {
  test(`/${path} loads whole`, async ({ page }) => {
    const problems = collectProblems(page);
    const response = await page.goto(BASE + path);
    expect(response?.status()).toBe(200);
    await hydrated(page);
    expect(problems).toEqual([]);
    // The site's own font comes from its stylesheet
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/Inter/);
  });
}

test('links with and without a trailing slash both open the page', async ({ page }) => {
  const problems = collectProblems(page);
  for (const path of ['controllers', 'controllers/', 'pixels/ws2812', 'pixels/ws2812/']) {
    const response = await page.goto(BASE + path);
    expect(response?.status(), path).toBe(200);
    await hydrated(page);
    await expect(page.locator('h1')).toContainText(/Controllers|WS2812/);
  }
  expect(problems).toEqual([]);
});

test('moving around, searching, and the links on About stay in the folder', async ({ page }) => {
  const problems = collectProblems(page);
  await page.goto(BASE);
  await hydrated(page);
  await page.locator('.category-card', { hasText: 'Controllers' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `${BASE}controllers`);
  await page.locator('tr[data-row-id="falcon-f16v5"] .data-table-entry-link').click();
  await expect(page).toHaveURL((url) => url.pathname === `${BASE}controllers/falcon-f16v5`);

  await page.keyboard.press('Control+k');
  await page.keyboard.type('ws2812b');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL((url) => url.pathname.startsWith(`${BASE}pixels/`));

  await page.goto(`${BASE}about`);
  await hydrated(page);
  await page.locator('.prose').getByRole('link', { name: 'Pixel Decoders' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `${BASE}pixel-decoders`);
  await expect(page.locator('h1')).toHaveText('Pixel Decoders');
  expect(problems).toEqual([]);
});

test('an unknown path gets the styled not-found page', async ({ page }) => {
  const response = await page.goto(`${BASE}no-such-page-anywhere`);
  expect(response?.status()).toBe(404);
  await hydrated(page);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/Inter/);
});

test('search engines are pointed at the real site', async ({ page }) => {
  await page.goto(`${BASE}pixels/ws2812`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://awesomeled.xyz/pixels/ws2812'
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    'https://awesomeled.xyz/og/pixels/ws2812.jpg'
  );
});
