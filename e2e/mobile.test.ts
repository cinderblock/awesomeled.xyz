import { test, expect, type Page } from '@playwright/test';
import { gotoReady, searchParams } from './helpers';

// How far the page can be dragged sideways (0 = it fits)
const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const PAGES = [
  '/',
  '/controllers',
  '/controllers/falcon-f16v4',
  '/compare?e=controllers/falcon-f16v4,controllers/falcon-f16v5',
  '/search?q=falcon',
  '/shortlists',
  '/about',
  '/protocols',
  '/protocols/ws2811',
  '/designer',
];

test.describe('Phone widths', () => {
  for (const width of [320, 390]) {
    test(`no page scrolls sideways at ${width}px`, async ({ page }) => {
      test.slow(); // several full page loads
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await gotoReady(page, path);
        expect(await sidewaysOverflow(page), `${path} at ${width}px`).toBe(0);
      }
    });
  }

  test('small controls are at least 24 px to touch', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    const expectBigEnough = async (selector: string, sides: ('width' | 'height')[]) => {
      const targets = page.locator(selector);
      await expect(targets.first(), selector).toBeVisible();
      const sizes = await targets.evaluateAll((elements) =>
        elements.map((el) => {
          const { width, height } = el.getBoundingClientRect();
          return { width, height };
        })
      );
      for (const side of sides)
        expect(Math.min(...sizes.map((size) => size[side])), `${selector} ${side}`).toBeGreaterThan(
          23.9
        );
    };
    await gotoReady(page, '/controllers');
    await expectBigEnough('.data-table-select-target', ['width', 'height']);
    await expectBigEnough('.site-footer-nav a', ['width', 'height']);
    await gotoReady(page, '/controllers/falcon-f16v4');
    await expectBigEnough('.entry-source > a', ['width', 'height']);
    await expectBigEnough('.entry-source-note > summary', ['width', 'height']);
    await gotoReady(page, '/protocols');
    await expectBigEnough('.proto-members > a', ['height']);
  });

  test('the header still fits when the page is set in a wider font', async ({ page }) => {
    // Until Inter arrives (or if it never does) the text is in whatever the
    // device has, and on Linux that is a much wider face: the header's
    // buttons used to slide 5 to 9 px off a phone screen. Stand in for that
    // with no web font at all and extra letter spacing.
    await page.route('**/*', (route) =>
      route.request().resourceType() === 'font' ? route.abort() : route.continue()
    );
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await gotoReady(page, '/search?q=falcon');
      await page.addStyleTag({
        content:
          "body { font-family: Verdana, 'DejaVu Sans', sans-serif; letter-spacing: 0.02em; }",
      });
      await expect.poll(() => sidewaysOverflow(page), { message: `at ${width}px` }).toBe(0);
      // Nothing was pushed out to make it fit: search and the theme switch are still there
      await expect(page.getByRole('button', { name: 'Search everything' })).toBeInViewport({
        ratio: 1,
      });
      await expect(page.getByRole('banner').getByRole('button').last()).toBeInViewport({
        ratio: 1,
      });
    }
  });

  test('the header keeps its logo on one line and its search within reach', async ({ page }) => {
    // The header is the same on every page; this is the lightest one
    await gotoReady(page, '/about');
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      const logo = await page.locator('.site-logo').boundingBox();
      expect(logo!.height, `logo height at ${width}px`).toBeLessThan(40);
      await expect(page.getByRole('button', { name: 'Search everything' })).toBeVisible();
    }
  });

  test('what the header drops on the smallest phones is in the footer', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await gotoReady(page, '/');
    await expect(page.getByRole('banner').getByRole('link', { name: 'About' })).toBeHidden();
    await page.locator('footer').getByRole('link', { name: 'About' }).click();
    await expect(page).toHaveURL(/\/about$/);
  });
});

test.describe('Fields', () => {
  const FIELDS = [
    { path: '/', field: '#home-search-input' },
    { path: '/controllers', field: '.data-table-search-input' },
    { path: '/protocols', field: '.combobox input' },
    { path: '/designer', field: '.designer-title-input' },
    { path: '/search', field: '.search-page-input input' },
  ];

  test('iOS has no reason to zoom: every field is 16px or more, in the site font', async ({
    page,
  }) => {
    test.slow(); // several full page loads
    await page.setViewportSize({ width: 375, height: 667 });
    for (const { path, field } of FIELDS) {
      await gotoReady(page, path);
      await expect(page.locator(field).first(), path).toBeVisible();
      const small = await page.locator('input, select, textarea').evaluateAll((fields) =>
        fields
          .map((el) => ({ el, style: getComputedStyle(el) }))
          .filter(
            ({ style }) => parseFloat(style.fontSize) < 16 || !style.fontFamily.includes('Inter')
          )
          .map(({ el, style }) => `${el.outerHTML.slice(0, 80)}: ${style.font}`)
      );
      expect(small, path).toEqual([]);
    }
  });

  for (const view of ['cards', 'table']) {
    test(`search gets a full row, with the buttons on one row under it: ${view}`, async ({
      page,
    }) => {
      await page.addInitScript(
        (view) => localStorage.setItem('awesomeled_table_view', JSON.stringify(view)),
        view
      );
      for (const width of [320, 375, 430]) {
        await page.setViewportSize({ width, height: 667 });
        // A search makes the count beside the buttons as long as it gets
        await gotoReady(page, '/controllers?q=falcon');
        const search = (await page.locator('.data-table-search').boundingBox())!;
        const controls = (await page.locator('.data-table-controls-inner').boundingBox())!;
        expect(search.width, `at ${width}px`).toBeGreaterThan(controls.width - 1);
        const tools = page.locator('.data-table-tools');
        const middles = await tools.evaluateAll((groups) =>
          groups.map((group) => {
            const box = group.getBoundingClientRect();
            return Math.round(box.top + box.height / 2);
          })
        );
        expect(new Set(middles).size, `rows of buttons at ${width}px`).toBe(1);
        expect(middles[0]).toBeGreaterThan(search.y + search.height);
      }
    });
  }
});

const html = (page: Page) => page.locator('html');
const cards = (page: Page) => page.locator('.data-table-container tbody tr[data-row-id]');
const tableHead = (page: Page) => page.locator('.data-table-container thead');
const firstName = (page: Page) => cards(page).first().locator('td[data-col="name"]').innerText();

test.describe('Card list', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
  });

  test('a phone gets a card per entry instead of a wide table', async ({ page }) => {
    await gotoReady(page, '/controllers');
    await expect(html(page)).toHaveAttribute('data-table-layout', 'cards');
    await expect(tableHead(page)).toBeHidden();

    // Cards stack down the page, each as wide as the screen allows
    const first = (await cards(page).nth(0).boundingBox())!;
    const second = (await cards(page).nth(1).boundingBox())!;
    expect(first.width).toBeGreaterThan(330);
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);

    // Short, so a screen holds several: who makes it, what it is, what it costs
    expect(first.height).toBeLessThan(130);
    const short = cards(page).filter({ has: page.getByText('Falcon F16V5', { exact: true }) });
    await expect(short.locator('.data-table-facts')).toContainText('16 outputs');
    await expect(short.locator('td[data-col="price"]')).toBeVisible();
    await expect(short.locator('td[data-col="outputs.count"]')).toBeHidden();
  });

  test('a short card adds what the list is sorted by or filtered on', async ({ page }) => {
    await gotoReady(page, '/controllers?sort=status&f=outputs.count:16-');
    const card = cards(page).filter({ has: page.getByText('Falcon F16V5', { exact: true }) });
    await expect(card.locator('td[data-col="status"]')).toBeVisible();
    await expect(card.locator('td[data-col="outputs.count"]')).toBeVisible();
    await expect(card.locator('td[data-col="updated"]')).toBeHidden();
  });

  test('full cards have every column, and the choice sticks', async ({ page }) => {
    await gotoReady(page, '/controllers');
    await page.getByRole('button', { name: 'Show full cards' }).click();
    await expect(cards(page).first().locator('.data-table-facts')).toBeHidden();

    // Each value carries its column's name; what an entry doesn't record is left out
    const label = await cards(page)
      .first()
      .locator('td[data-col="outputs.count"]')
      .evaluate((cell) => getComputedStyle(cell, '::before').content);
    expect(label).toBe('"Outputs"');
    const blanks = page.locator(
      '.data-table-container tbody :is(td[data-empty], td:has(> .data-table-null:only-child))'
    );
    expect(await blanks.count()).toBeGreaterThan(0);
    expect(
      await blanks.evaluateAll(
        (cells) => cells.filter((cell) => cell.getClientRects().length > 0).length
      )
    ).toBe(0);

    await gotoReady(page, '/pixels');
    await expect(html(page)).toHaveAttribute('data-density', 'comfortable');
    await expect(cards(page).first().locator('td[data-col="updated"]')).toBeVisible();
  });

  test("no category's cards scroll sideways", async ({ page }) => {
    test.slow(); // a dozen full page loads
    await gotoReady(page, '/');
    const categories = await page
      .locator('.category-tab')
      .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('href')!));
    expect(categories.length).toBeGreaterThan(10);
    for (const path of categories) {
      await gotoReady(page, path);
      await expect(cards(page).first()).toBeVisible();
      expect(await sidewaysOverflow(page), path).toBe(0);
    }
  });

  test('tapping anywhere on a card opens its entry', async ({ page }) => {
    await gotoReady(page, '/controllers');
    const card = cards(page).first();
    const id = await card.getAttribute('data-row-id');
    const box = (await card.boundingBox())!;
    // A blank corner of the card, well away from the name
    await page.mouse.click(box.x + box.width - 12, box.y + box.height - 8);
    await expect(page).toHaveURL(new RegExp(`/controllers/${id}$`));
  });

  test("a card's own controls work without opening the entry", async ({ page }) => {
    await gotoReady(page, '/controllers?q=falcon');
    await page.getByRole('checkbox', { name: 'Compare Falcon F16V4', exact: true }).check();
    await expect(
      page.getByRole('complementary', { name: 'Entries picked for comparison' })
    ).toContainText('Falcon F16V4');

    // A value pill filters by that value, as it does in the table
    await page.getByRole('button', { name: 'Show full cards' }).click();
    await cards(page).first().locator('td[data-col="status"] .badge').click();
    await expect.poll(() => searchParams(page).get('f')).toMatch(/^status:/);
    await expect(page).toHaveURL(/\/controllers\?/);
  });

  test('sorting moves from the column headers to a Sort menu', async ({ page }) => {
    await gotoReady(page, '/controllers');
    const before = await firstName(page);

    await page.getByRole('button', { name: 'Sort', exact: true }).click();
    const byName = page.getByRole('menuitem', { name: /^Name/ });
    await byName.click();
    await expect.poll(() => searchParams(page).get('sort')).toBe('name');
    await expect(byName).toContainText('sorted ascending');

    // The menu stays open, so a second tap reverses
    await byName.click();
    await expect.poll(() => searchParams(page).get('sort')).toBe('name.');
    await expect(byName).toContainText('sorted descending');
    await expect.poll(() => firstName(page)).not.toBe(before);

    await page.getByRole('menuitem', { name: 'Default order' }).click();
    await expect.poll(() => searchParams(page).has('sort')).toBe(false);
    await expect.poll(() => firstName(page)).toBe(before);
  });

  test('table or cards is a choice, and it sticks', async ({ page }) => {
    await gotoReady(page, '/controllers');
    await page.getByRole('button', { name: 'Show as a table' }).click();
    await expect(html(page)).toHaveAttribute('data-table-layout', 'table');
    await expect(tableHead(page)).toBeVisible();

    // Remembered on this device, for every category
    await gotoReady(page, '/pixels');
    await expect(html(page)).toHaveAttribute('data-table-layout', 'table');

    await page.getByRole('button', { name: 'Show as cards' }).click();
    await expect(html(page)).toHaveAttribute('data-table-layout', 'cards');
    await expect(tableHead(page)).toBeHidden();
  });

  test('a wide screen keeps the table, and can ask for cards', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page, '/controllers');
    await expect(html(page)).toHaveAttribute('data-table-layout', 'table');
    await expect(tableHead(page)).toBeVisible();

    await page.getByRole('button', { name: 'Show as cards' }).click();
    await expect(html(page)).toHaveAttribute('data-table-layout', 'cards');
    // Several cards per row, none cut off at the edge
    const first = (await cards(page).nth(0).boundingBox())!;
    const second = (await cards(page).nth(1).boundingBox())!;
    expect(second.y).toBe(first.y);
    expect(second.x).toBeGreaterThan(first.x + first.width - 1);
    expect(await sidewaysOverflow(page)).toBe(0);
  });
});

test.describe('Tapping', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('a badge explains itself, and the next tap closes it', async ({ page }) => {
    await gotoReady(page, '/controllers/falcon-f16v5');
    const tip = page.getByRole('tooltip');
    await expect(tip).toHaveCount(0);
    const badge = page.locator('.icon-badge', { hasText: 'Standalone' }).first();
    for (const next of [badge, page.getByRole('heading', { level: 1 })]) {
      await badge.tap();
      await expect(tip).toContainText('no computer needed');
      await next.tap();
      await expect(tip).toHaveCount(0);
    }
  });

  test('a price in another currency says what it is in dollars', async ({ page }) => {
    // In a table, on a tap; a card is one big link, so there the entry says it
    await page.addInitScript(() =>
      localStorage.setItem('awesomeled_table_view', JSON.stringify('table'))
    );
    await gotoReady(page, '/controllers?q=deskontrol+lite+16&cols=name,price');
    await page.locator('td[data-col="price"] .tabular-nums').first().tap();
    await expect(page.getByRole('tooltip')).toContainText(/^About \$[\d,]+ USD \(rate as of /);

    await gotoReady(page, '/controllers/deskontrol-lite-16');
    await expect(page.locator('.price-converted')).toHaveText(/^About \$[\d,]+ USD \(rate as of /);
  });

  test('a menu closes when the page around it is tapped', async ({ page }) => {
    await gotoReady(page, '/controllers');
    await page.getByRole('button', { name: 'Sort', exact: true }).tap();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    // The strip of page beside the menu, whichever side has more room
    const x = box.x > 390 - box.x - box.width ? box.x / 2 : (box.x + box.width + 390) / 2;
    await page.touchscreen.tap(x, box.y + box.height / 2);
    await expect(menu).toHaveCount(0);
  });

  test('a fact is corrected from its label, without a flag on every row', async ({ page }) => {
    await gotoReady(page, '/controllers/falcon-f16v4');
    await expect(page.locator('.fact-correction').first()).toBeHidden();
    await page.getByRole('button', { name: 'Max pixels per output: what it means' }).tap();
    await expect(
      page.getByRole('dialog').getByRole('link', { name: 'Suggest a correction' })
    ).toHaveAttribute('href', /Max\+pixels\+per\+output/);
  });

  test('an explanation closes when plain text is tapped', async ({ page }) => {
    await gotoReady(page, '/pixels/ws2815');
    await page
      .getByRole('button', { name: /: what it means$/ })
      .first()
      .tap();
    const popover = page.getByRole('dialog');
    await expect(popover).toBeVisible();
    await page.getByRole('heading', { level: 1 }).tap();
    await expect(popover).toHaveCount(0);
  });

  test('a part picker closes when the page around it is tapped', async ({ page }) => {
    await gotoReady(page, '/protocols');
    await page.locator('.combobox').first().getByRole('combobox').tap();
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    // The list opens under the field, so what is just above it is plain page
    const field = (await page.locator('.combobox').first().boundingBox())!;
    await page.touchscreen.tap(field.x + 20, field.y - 30);
    await expect(list).toHaveCount(0);
  });

  test('copying a table falls back to plain text where a browser allows only that', async ({
    page,
  }) => {
    await gotoReady(page, '/controllers?q=falcon');
    await page.evaluate(() => {
      navigator.clipboard.write = () => Promise.reject(new DOMException('', 'NotAllowedError'));
      navigator.clipboard.writeText = (text) => {
        document.documentElement.dataset.copied = text;
        return Promise.resolve();
      };
    });
    await page.getByRole('button', { name: 'Share & export' }).tap();
    await page.getByRole('menuitem', { name: 'Copy for a spreadsheet' }).tap();
    await expect(page.locator('.toast')).toContainText('for a spreadsheet');
    await expect(html(page)).toHaveAttribute('data-copied', /^Name\t/);
  });
});
