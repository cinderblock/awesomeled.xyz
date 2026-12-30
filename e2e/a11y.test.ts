import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { gotoReady } from './helpers';

// Automated accessibility checks (axe-core) on the pages people land on, in
// both themes. They catch what a reviewer cannot see by eye: text a shade too
// light for its background, a link that is only an icon, a button whose
// spoken name is not the word printed on it.
//
// The System Designer's first screen is checked here; its pickers, warnings
// and phone layout are checked in designer.test.ts.

const PAGES = [
  '/',
  '/controllers',
  '/pixels',
  '/controllers/falcon-f16v5',
  '/microboards/beaglebone-black',
  // The power categories sit 15° apart on the color wheel: each hue is checked
  '/power-supplies',
  '/fuses',
  '/wire',
  '/power-supplies/mean-well-lrs-350-5',
  '/fuses/blue-sea-5026',
  '/wire/belden-5300ue',
  '/search?q=falcon',
  '/compare?e=controllers/falcon-f16v5,controllers/pixlite-16-mk2-eco',
  '/shortlists',
  '/contribute',
  '/about',
  '/system-overview',
  '/protocols',
  '/protocols/ws2811',
  '/protocols/apa102',
  '/designer',
  '/nothing-is-here',
];

// WCAG 2.0 / 2.1 / 2.2, levels A and AA, plus axe's best practices
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/**
 * One line per rule broken, with the first few offenders: readable in a test
 * report. `within` limits the check to one part of the page (an open menu),
 * which is much quicker than re-checking a 136-row table behind it.
 */
async function violations(page: Page, within?: string): Promise<string[]> {
  // Anything still fading in is measured half transparent, and its text then
  // reads as low contrast. Let entrance animations and transitions finish:
  // they may start a frame or two after the page says it is ready.
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    for (let round = 0; round < 20; round++) {
      await frame();
      await frame();
      const running = document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === 'running' &&
            animation.effect?.getComputedTiming().endTime !== Infinity
        );
      if (running.length === 0) return;
      await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
    }
  });
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  if (within) builder = builder.include(within);
  const results = await builder.analyze();
  return results.violations.map(
    (violation) =>
      `${violation.id} (${violation.nodes.length}): ${violation.help}\n` +
      violation.nodes
        .slice(0, 3)
        .map((node) => `    ${node.target.join(' ')}\n      ${node.failureSummary ?? ''}`)
        .join('\n')
  );
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`Accessibility, ${theme} theme`, () => {
    test.beforeEach(async ({ context }) => {
      await context.addInitScript((value) => localStorage.setItem('theme', value), theme);
    });

    for (const path of PAGES) {
      test(path, async ({ page }) => {
        test.slow();
        await gotoReady(page, path);
        expect(await violations(page)).toEqual([]);
      });
    }

    test('a category as cards on a phone', async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoReady(page, '/controllers');
      expect(await violations(page)).toEqual([]);
    });

    test('with each menu, panel and palette open', async ({ page }) => {
      test.slow();
      await gotoReady(page, '/controllers');

      await page.getByRole('button', { name: /Creator column/ }).click();
      await expect(page.locator('.column-header-popover')).toBeVisible();
      expect(await violations(page, '.column-header-popover')).toEqual([]);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: /^Choose columns/ }).click();
      await expect(page.locator('.column-picker')).toBeVisible();
      expect(await violations(page, '.column-picker')).toEqual([]);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: /^Filters/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await violations(page, '.filter-drawer')).toEqual([]);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Search everything' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await violations(page, '.search-palette')).toEqual([]);
    });
  });
}

test.describe('Keyboard', () => {
  test('the first Tab stop skips to the page content', async ({ page }) => {
    // A category page: its tab strip scrolls the active tab into view on
    // load, which once moved the keyboard's starting point along with it
    await gotoReady(page, '/controllers');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();

    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    // The address is left alone: no #fragment to end up in a shared link
    expect(new URL(page.url()).hash).toBe('');
  });

  // The category strip is closed on the home page, and its scroll arrows are
  // faded out when there is nothing to scroll to. Both once stayed in the Tab
  // order: 14 stops with nothing on screen before the home page's search box.
  for (const { path, search, width } of [
    { path: '/', search: 'Search every category', width: 1280 },
    { path: '/controllers', search: 'Search Controllers', width: 1280 },
    { path: '/controllers', search: 'Search Controllers', width: 800 },
  ]) {
    test(`every Tab stop on the way to the search box is visible: ${path} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoReady(page, path);
      const box = page.getByRole('searchbox', { name: search });
      const stops: string[] = [];
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        if (await box.evaluate((el) => el === document.activeElement)) break;
        // Arrows fade in and out as the strip scrolls: wait for it to settle
        const stop = page.locator(':focus');
        const label = await stop.evaluate(
          (el) => el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName
        );
        await expect
          .poll(
            () =>
              stop.evaluate((el) =>
                el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
              ),
            { message: `"${label}" has focus and can be seen` }
          )
          .toBe(true);
        stops.push(label);
      }
      await expect(box).toBeFocused();
      if (path === '/') {
        expect(stops.length, stops.join(', ')).toBeLessThan(12);
        await expect(page.getByRole('navigation', { name: 'Categories' })).toHaveCount(0);
      }
    });
  }

  test('a new page gets the focus on its heading, wherever the link was', async ({ page }) => {
    await gotoReady(page, '/about');
    // The first page is left alone: the first Tab stop is the skip link
    await expect(page.locator('body')).toBeFocused();

    await page.getByRole('navigation', { name: 'Categories' }).getByText('Fuses').click();
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Fuses');
    await expect(heading).toBeFocused();

    // A changed query string is the same page: the search box keeps the focus
    const search = page.getByRole('searchbox', { name: 'Search Fuses' });
    await search.fill('holder');
    await expect(page).toHaveURL(/q=holder/);
    await expect(search).toBeFocused();
    // Escape clears the box, as in any search box, and stays there
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();

    // From entry to entry the heading is the same element with a new text
    await page.locator('.data-table-entry-link').first().click();
    await expect(page).toHaveURL(/\/fuses\/./);
    await expect(heading).toBeFocused();
    const first = await heading.innerText();
    await page.keyboard.press('j');
    await expect(heading).not.toHaveText(first);
    await expect(heading).toBeFocused();
  });

  test('rows are walked, picked, and compared without a mouse', async ({ page }) => {
    await gotoReady(page, '/controllers');
    const names = page.locator('.data-table-container .data-table-entry-link');
    const said = page.getByRole('status').filter({ hasText: /comparison/ });

    await page.keyboard.press('/');
    await page.keyboard.press('ArrowDown');
    await expect(names.nth(0)).toBeFocused();
    await page.keyboard.press('x');
    await expect(said).toHaveText(/ added to comparison, 1 of 4\. Pick one more to compare\.$/);

    // Far enough down that the page scrolls: the row stays clear of the bars
    for (let i = 0; i < 30; i++) await page.keyboard.press('j');
    await expect(names.nth(30)).toBeFocused();
    for (let i = 0; i < 25; i++) await page.keyboard.press('k');
    await expect(names.nth(5)).toBeFocused();
    const covered = await names.nth(5).evaluate((link) => {
      const { left, top, height } = link.getBoundingClientRect();
      const hit = document.elementFromPoint(left + 5, top + height / 2);
      return !link.contains(hit);
    });
    expect(covered, 'the focused row is under something').toBe(false);

    await page.keyboard.press('x');
    await expect(said).toHaveText(/2 of 4\. Press C to compare\.$/);
    await expect(names.nth(5)).toBeFocused();

    await page.keyboard.press('c');
    await expect(page).toHaveURL(/\/compare\?e=/);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test("an entry's picture opens as a dialog and gives focus back", async ({ page }) => {
    await gotoReady(page, '/microboards/beaglebone-black');
    const thumb = page.getByRole('button', { name: /^Enlarge image of/ });
    await thumb.focus();
    await page.keyboard.press('Enter');

    const viewer = page.getByRole('dialog', { name: /full size$/ });
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole('img')).toBeVisible();
    // Focus is inside the dialog, and Tab cannot leave it
    await expect(viewer.getByRole('button', { name: 'Close image' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(viewer.getByRole('button', { name: 'Close image' })).toBeFocused();
    expect(await violations(page, '.image-modal')).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    await expect(thumb).toBeFocused();
  });
});

test.describe('Fonts', () => {
  test('fonts and stylesheets come from this site, not a font service', async ({ page }) => {
    const origin = new URL(test.info().project.use.baseURL!).origin;
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!['font', 'stylesheet'].includes(request.resourceType())) return;
      if (/^https?:/.test(url) && new URL(url).origin !== origin) elsewhere.push(url);
    });
    await gotoReady(page, '/controllers/falcon-f16v5');
    await page.evaluate(() => document.fonts.ready);
    expect(elsewhere).toEqual([]);

    // Inter arrived, from this site, and is what the page is set in
    const fonts = await page.evaluate(() =>
      [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family)
    );
    expect(fonts.map((family) => family.replace(/"/g, ''))).toContain('Inter');
  });
});
