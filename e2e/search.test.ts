import { test, expect } from '@playwright/test';
import { gotoReady } from './helpers';

const palette = (page: import('@playwright/test').Page) =>
  page.getByRole('dialog', { name: 'Search Awesome LED' });

test.describe('Search everything', () => {
  test('Ctrl+K finds an entry in another category and Enter opens it', async ({ page }) => {
    await gotoReady(page, '/connectors');
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog).toBeVisible();

    // spaced and lower-cased on purpose: part numbers are typed every which way
    await dialog.getByRole('combobox').fill('falcon f16 v4');
    const first = dialog.getByRole('option').first();
    await expect(first).toContainText('Falcon F16V4');
    await expect(first).toContainText('Controllers');

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/controllers\/falcon-f16v4$/);
    await expect(page.locator('h1')).toContainText('Falcon F16V4');
    await expect(dialog).toBeHidden();
  });

  test('arrow keys move the selection and Escape closes', async ({ page }) => {
    await gotoReady(page, '/about');
    await page.getByRole('button', { name: 'Search everything' }).click();
    const dialog = palette(page);
    const input = dialog.getByRole('combobox');
    await input.fill('ws28');

    const options = dialog.getByRole('option');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(options.first()).toHaveAttribute('aria-selected', 'false');
    // the input points assistive tech at the selected option
    await expect(input).toHaveAttribute('aria-activedescendant', 'search-option-1');
    await page.keyboard.press('ArrowUp');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');

    // A screen reader is told how much there is to move through
    await expect(dialog.getByRole('status')).toHaveText(/^\d+ (or more )?results$/);
    await input.fill('zzzzqqq');
    await expect(dialog.getByRole('status')).toHaveText('No results');

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Search everything' })).toBeFocused();
  });

  test('with nothing typed it lists the categories and pages', async ({ page }) => {
    await gotoReady(page, '/');
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await expect(dialog.getByRole('option')).toHaveCount(15 + 4);
    await dialog.getByRole('option', { name: /^Pixel ICs/ }).click();
    await expect(page).toHaveURL(/\/pixel-ics$/);
  });

  test('"/" opens it where no table owns the key, and searches the table where one does', async ({
    page,
  }) => {
    await gotoReady(page, '/about');
    await page.keyboard.press('/');
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press('Escape');

    await gotoReady(page, '/controllers');
    await page.keyboard.press('/');
    await expect(page.getByRole('searchbox', { name: 'Search Controllers' })).toBeFocused();
    await expect(palette(page)).toBeHidden();
  });

  test('a maker name finds its products', async ({ page }) => {
    await gotoReady(page, '/');
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await dialog.getByRole('combobox').fill('worldsemi');
    const options = dialog.getByRole('option');
    await expect(options.first()).toContainText('WorldSemi');
    // several products, not one lucky hit
    await expect(options.filter({ hasText: 'WorldSemi' }).nth(2)).toBeVisible();
  });

  test('nonsense says so instead of showing an empty box', async ({ page }) => {
    await gotoReady(page, '/');
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await dialog.getByRole('combobox').fill('zzzzqqqq');
    await expect(dialog).toContainText('Nothing matches');
  });
});

test.describe('Search page', () => {
  test('nothing found: searches that work, and how to add it', async ({ page }) => {
    await gotoReady(page, '/search?q=falcon%20zzzzqqqq');
    await expect(page.locator('.search-page-status')).toContainText('Nothing matches');
    const missing = page.getByRole('link', { name: 'Tell us about it' });
    await expect(missing).toHaveAttribute('href', /issues\/new\?.*name=falcon\+zzzzqqqq/);
    await expect(page.getByRole('link', { name: 'add it yourself' })).toBeVisible();

    // One of its words does find something
    await page.locator('.search-example', { hasText: 'falcon' }).click();
    await expect(page).toHaveURL(/\/search\?q=falcon$/);
    await expect(page.getByRole('searchbox', { name: 'Search every category' })).toHaveValue(
      'falcon'
    );
    await expect(page.locator('.search-page-group').first()).toBeVisible();
    await expect(missing).toHaveCount(0);

    // No word to keep: the home page's examples
    await gotoReady(page, '/search?q=zzzzqqqq');
    await expect(page.locator('.search-example')).toHaveCount(6);
  });

  test('the footer stays put when results arrive', async ({ page }) => {
    await page.addInitScript(() => {
      const shifts: number[] = [];
      Object.assign(window, { shifts });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          shifts.push((entry as PerformanceEntry & { value: number }).value);
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await gotoReady(page, '/search?q=falcon');
    await expect(page.locator('.search-page-group').first()).toBeVisible();
    const total = await page.evaluate(() =>
      (window as unknown as { shifts: number[] }).shifts.reduce((sum, value) => sum + value, 0)
    );
    expect(total).toBeLessThan(0.02);
  });

  test('lists every match grouped by category, and the URL carries the query', async ({ page }) => {
    await gotoReady(page, '/search?q=falcon');
    await expect(page.locator('.search-page-status')).toContainText(/\d+ results? in \d+ categor/);
    const controllers = page.locator('.search-page-group', { hasText: 'Controllers' });
    await expect(controllers.locator('.search-result').first()).toContainText('Falcon');

    const input = page.getByRole('searchbox', { name: 'Search every category' });
    await input.fill('sk6812');
    await expect(page).toHaveURL(/\/search\?q=sk6812$/);
    await expect(page.locator('.search-page-group').first()).toContainText('SK6812');

    // into the full table, keeping the query
    await page
      .locator('.search-page-group')
      .first()
      .getByRole('link', { name: 'Open in the table' })
      .click();
    await expect(page).toHaveURL(/\?q=sk6812$/);
    await expect(page.getByRole('searchbox').first()).toHaveValue('sk6812');
  });

  for (const { path, name } of [
    { path: '/search', name: 'Search every category' },
    { path: '/controllers', name: 'Search Controllers' },
  ]) {
    test(`typing on while the address catches up loses nothing: ${path}`, async ({ page }) => {
      await gotoReady(page, path);
      const box = page.getByRole('searchbox', { name });
      // The address follows the box after a pause. Type one more word at the
      // worst moment: the address is new, the page has not rendered it yet.
      await box.evaluate((input: HTMLInputElement) => {
        const replaceState = history.replaceState.bind(history);
        history.replaceState = (state, title, url) => {
          replaceState(state, title, url);
          if (!String(url).endsWith('q=falcon')) return;
          const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
          setValue.set!.call(input, 'falcon f16');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          const watch = () => {
            if (input.value !== 'falcon f16') input.dataset.lost = input.value;
            requestAnimationFrame(watch);
          };
          requestAnimationFrame(watch);
        };
      });
      await box.fill('falcon');
      await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('falcon f16');
      await expect(box).toHaveValue('falcon f16');
      await expect(box).not.toHaveAttribute('data-lost');

      // An address from elsewhere still fills the box
      await page.evaluate(() => {
        history.pushState(null, '', '?q=pixlite');
        history.pushState(null, '', '?q=wled');
        history.back();
      });
      await expect(box).toHaveValue('pixlite');
    });
  }

  test('spellings of one thing find the same entries, here and in the tables', async ({ page }) => {
    const counts = async (spellings: string[], status: string, box: string) => {
      const seen: string[] = [];
      for (const query of spellings) {
        await page.getByRole('searchbox', { name: box }).fill(query);
        await expect(page).toHaveURL((url) => url.searchParams.get('q') === query);
        seen.push(await page.locator(status).innerText());
      }
      return [...new Set(seen)];
    };
    const artNet = ['artnet', 'art-net', 'art net'];
    await gotoReady(page, '/search?q=falcon');
    // counts() reads the line once: the index has to be there first
    await expect(page.locator('.search-page-status')).toContainText(' results in ');
    expect(await counts(artNet, '.search-page-status', 'Search every category')).toEqual([
      expect.stringMatching(/^\d{2,} results in /),
    ]);
    await expect(page.locator('.search-result-name mark').first()).toHaveText(/^art.?net$/i);

    await gotoReady(page, '/controllers');
    expect(await counts(artNet, '.data-table-count', 'Search Controllers')).toEqual([
      expect.stringMatching(/^\d{2,} of /),
    ]);
  });

  test('the palette hands over to the search page for long result lists', async ({ page }) => {
    await gotoReady(page, '/');
    await page.keyboard.press('Control+k');
    const dialog = palette(page);
    await dialog.getByRole('combobox').fill('ws');
    await dialog.getByRole('option', { name: /^See all \d+\+? results/ }).click();
    await expect(page).toHaveURL(/\/search\?q=ws$/);
    await expect(page.locator('.search-page-group').first()).toBeVisible();
  });

  test('one question can name colors, a voltage, and a feature', async ({ page }) => {
    await gotoReady(page, '/search?q=rgbw%2012v%20backup');
    await expect(page.locator('.search-page-group').first()).toContainText('WS2815 RGBW');

    // Pixels and chips with a white channel, by one filter
    for (const [path, part] of [
      ['/pixels', 'SK6812RGBW'],
      ['/pixel-ics', 'WS2814'],
    ]) {
      await gotoReady(page, `${path}?f=color.type:RGBW`);
      const names = page.locator('.data-table-container tbody td[data-col="name"]');
      await expect(names.filter({ hasText: part }).first()).toBeVisible();
      await expect(names.filter({ hasText: /^WS2812$/ })).toHaveCount(0);
    }
  });

  test('the index covers every category', async ({ request }) => {
    const docs: { c: string; i: string; n: string }[] = await (
      await request.get('/search-index.json')
    ).json();
    expect(docs.length).toBeGreaterThan(400);
    expect(new Set(docs.map((d) => d.c)).size).toBe(15);
    expect(docs.every((d) => d.i && d.n)).toBe(true);
  });
});

test.describe('Missing pages', () => {
  test('an unknown address suggests the closest entries', async ({ page }) => {
    await gotoReady(page, '/somewhere/else/falcon-f16');
    await expect(page.locator('h1')).toHaveText('There is nothing at this address');
    await expect(page).toHaveTitle(/Page not found/);

    const suggestions = page.locator('.not-found-suggestions .search-result');
    await expect(suggestions.first()).toContainText('Falcon F16');
    await suggestions.first().click();
    await expect(page).toHaveURL(/\/controllers\/falcon-f16v\d$/);
  });

  test('another name for an entry leads to it', async ({ page }) => {
    await gotoReady(page, '/pixels/ws2812b');
    await expect(page).toHaveURL(/\/pixels\/ws2812$/);
    await expect(page.locator('h1')).toContainText('WS2812');
  });

  test('capitals in an address do not matter', async ({ page }) => {
    await gotoReady(page, '/Pixels?q=ws2815');
    await expect(page).toHaveURL(/\/pixels\?q=ws2815$/);
    await expect(page.locator('h1')).toContainText('Pixels');
  });

  test('the search button carries what the address asked for', async ({ page }) => {
    await gotoReady(page, '/somewhere/else/sk6812-rgbw');
    await page.getByRole('button', { name: 'Search the whole list' }).click();
    const dialog = palette(page);
    await expect(dialog.getByRole('combobox')).toHaveValue('sk6812 rgbw');
    await expect(dialog.getByRole('option').first()).toContainText('SK6812');
  });
});
