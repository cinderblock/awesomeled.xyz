import { test, expect } from '@playwright/test';
import { gotoReady } from './helpers';

test.describe('Basic functionality', () => {
  test('home page loads with category cards', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/^Awesome LED: /);
    await expect(page.locator('h1')).toHaveText('Awesome LED');

    // Check that category cards are rendered
    const categoryCards = page.locator('.category-card');
    await expect(categoryCards).toHaveCount(15);

    // Check first card has entry count
    await expect(categoryCards.first()).toContainText('entries');
  });

  test('page has correct meta description', async ({ page }) => {
    await page.goto('/');
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description).toContain('addressable LEDs');
  });

  test('navigation to category page works', async ({ page }) => {
    await page.goto('/');

    // Click on Controllers category card
    await page.click('.category-card >> text=Controllers');

    // Wait for navigation
    await expect(page).toHaveURL(/\/controllers/);
    await expect(page.locator('h1')).toContainText('Controllers');

    // Check that table is rendered with entries
    const tableRows = page.locator('.data-table tbody tr');
    await expect(tableRows.first()).toBeVisible();
  });

  test('navigation to entry page works', async ({ page }) => {
    await page.goto('/controllers');

    // Click the first entry's name (the first cell holds the external product
    // link, which opens a new tab)
    const firstLink = page.locator('.data-table tbody tr:first-child a.data-table-entry-link');
    const name = (await firstLink.innerText()).trim();
    await firstLink.click();

    // Should navigate to that entry's page
    await expect(page).toHaveURL(/\/controllers\/[^/?]+$/);
    await expect(page.locator('h1')).toContainText(name);

    // Should have breadcrumb with Home link
    await expect(page.locator('nav >> text=Home')).toBeVisible();
  });

  for (const [theme, system] of [
    ['dark', 'light'],
    ['light', 'dark'],
  ] as const) {
    test(`the ${theme} theme reaches the browser's own controls on a ${system} system`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: system });
      await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
      await gotoReady(page, '/about');
      await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
      // Paper is white whatever the screen shows
      await page.emulateMedia({ colorScheme: system, media: 'print' });
      await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
    });
  }

  test('about page loads', async ({ page }) => {
    await page.goto('/about');
    await expect(page).toHaveTitle(/About/);
    await expect(page.locator('h1')).toContainText('About');
  });

  test('header has navigation links', async ({ page }) => {
    await page.goto('/');

    // Wait for hydration
    await page.waitForLoadState('networkidle');

    // The site header (pages have headers of their own too)
    const header = page.getByRole('banner');
    await expect(header).toBeVisible();

    // Should have About link
    await expect(header.getByRole('link', { name: 'About' })).toBeVisible();
  });

  test('category nav appears on category pages', async ({ page }) => {
    await page.goto('/controllers');

    // Category nav should be visible
    const categoryTabs = page.locator('.category-tab');
    await expect(categoryTabs.first()).toBeVisible();

    // Active tab should be highlighted
    await expect(page.locator('.category-tab--active >> text=Controllers')).toBeVisible();
  });
});

test.describe('Tab navigation performance', () => {
  test('switching from Controllers to Pixels tab navigates and logs timing', async ({ page }) => {
    // Start on Controllers page
    await page.goto('/controllers');
    await expect(page.locator('h1')).toContainText('Controllers');

    // Wait for the page to be fully loaded
    await page.waitForLoadState('networkidle');

    // Find and click the Pixels tab
    const pixelsTab = page.locator('.category-tab >> text=Pixels');
    await expect(pixelsTab).toBeVisible();

    // Capture network requests during navigation
    const requests: { url: string; duration: number }[] = [];
    page.on('requestfinished', async (request) => {
      const timing = request.timing();
      if (timing) {
        requests.push({
          url: request.url(),
          duration: timing.responseEnd - timing.requestStart,
        });
      }
    });

    // Measure time to navigate to Pixels
    const startTime = Date.now();
    await pixelsTab.click();

    // Wait for the Pixels page to load (h1 should change)
    await expect(page.locator('h1')).toContainText('Pixels', { timeout: 10000 });
    const endTime = Date.now();

    const navigationTime = endTime - startTime;
    // Logged as a metric only, not asserted: this runs against the Vite dev
    // server (see playwright.config webServer), so the number reflects
    // dev-build overhead rather than production tab-switch speed, and a hard
    // threshold flakes on machine/CI load. The toContainText above is the real
    // assertion (navigation completed).
    console.log(`Tab navigation took ${navigationTime}ms`);
    console.log(`Network requests during navigation:`, requests.length);
  });

  test('multiple tab switches navigate and log timing', async ({ page }) => {
    // Start on Controllers page
    await page.goto('/controllers');
    await expect(page.locator('h1')).toContainText('Controllers');
    await page.waitForLoadState('networkidle');

    const tabSwitches = [
      { tab: 'Pixels', expected: 'Pixels' },
      { tab: 'Connectors', expected: 'Connectors' },
      { tab: 'DIY MicroBoards', expected: 'DIY MicroBoards' },
      { tab: 'Controllers', expected: 'Controllers' },
    ];

    for (const { tab, expected } of tabSwitches) {
      const tabElement = page.locator(`.category-tab >> text=${tab}`);
      await expect(tabElement).toBeVisible();

      const startTime = Date.now();
      await tabElement.click();
      await expect(page.locator('h1')).toContainText(expected, { timeout: 10000 });
      const endTime = Date.now();

      const navigationTime = endTime - startTime;
      // Logged as a metric only, not asserted (dev-server timing — see above).
      console.log(`Switch to ${tab} took ${navigationTime}ms`);
    }
  });
});

test.describe('Console errors', () => {
  test('home page should have no console errors', async ({ page }) => {
    const consoleErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    expect(consoleErrors).toEqual([]);
  });

  test('category page should have no console errors', async ({ page }) => {
    const consoleErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/controllers');
    await page.waitForLoadState('networkidle');

    expect(consoleErrors).toEqual([]);
  });

  test('entry page should have no console errors', async ({ page }) => {
    const consoleErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/controllers/falcon-f16v4');
    await page.waitForLoadState('networkidle');

    expect(consoleErrors).toEqual([]);
  });

  test('navigating between pages should produce no console errors', async ({ page }) => {
    const consoleErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // Navigate through multiple pages
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await page.click('.category-card >> text=Controllers');
    await expect(page).toHaveURL(/\/controllers/);
    await page.waitForLoadState('networkidle');

    await page.click('.category-tab >> text=Pixels');
    await expect(page).toHaveURL(/\/pixels/);
    // The URL changes before the new table renders: wait for the page itself
    await expect(page.locator('h1')).toContainText('Pixels');
    await page.waitForLoadState('networkidle');

    const firstLink = page.locator('.data-table tbody tr:first-child a.data-table-entry-link');
    await firstLink.click();
    await expect(page).toHaveURL(/\/pixels\/[^/?]+$/);
    await page.waitForLoadState('networkidle');

    expect(consoleErrors).toEqual([]);
  });
});

test.describe('Responsive layout', () => {
  test('page should not have horizontal scrollbar at wide viewport', async ({ page }) => {
    // Set a wide viewport width
    await page.setViewportSize({ width: 1920, height: 1080 });

    await page.goto('/controllers');
    await page.waitForLoadState('networkidle');

    // Wait for table to be visible
    const tableWrapper = page.locator('.data-table-scroll');
    await expect(tableWrapper).toBeVisible();

    // Check for actual horizontal scroll on the page (not inside scroll containers)
    // body.scrollWidth > body.clientWidth means there's horizontal overflow at page level
    const scrollInfo = await page.evaluate(() => {
      const body = document.body;
      const html = document.documentElement;

      return {
        // Check if page has horizontal scroll
        hasHorizontalScroll: body.scrollWidth > html.clientWidth,
        bodyScrollWidth: body.scrollWidth,
        htmlClientWidth: html.clientWidth,
      };
    });

    // The page itself should not have horizontal scroll
    // (Individual components like .data-table-scroll can have their own scroll)
    expect(scrollInfo.hasHorizontalScroll).toBe(false);

    // Scroll down to trigger sticky header
    await page.evaluate(() => window.scrollBy(0, 300));
    await page.waitForTimeout(100);

    // Check again after scrolling (with sticky header visible)
    const scrollInfoAfter = await page.evaluate(() => {
      const body = document.body;
      const html = document.documentElement;
      return {
        hasHorizontalScroll: body.scrollWidth > html.clientWidth,
      };
    });

    expect(scrollInfoAfter.hasHorizontalScroll).toBe(false);
  });

  test('page should not have unnecessary vertical scrollbar at tall viewport', async ({ page }) => {
    // Set a very tall viewport - taller than content should need
    await page.setViewportSize({ width: 1920, height: 2500 });

    // Use a category with fewer entries so content fits in viewport
    await page.goto('/level-converters');
    await page.waitForLoadState('networkidle');

    // Wait for table to be visible
    const tableWrapper = page.locator('.data-table-scroll');
    await expect(tableWrapper).toBeVisible();

    // Check if content height exceeds viewport (would cause vertical scrollbar)
    // If content fits, there should be no vertical scroll
    const scrollInfo = await page.evaluate(() => {
      const body = document.body;
      const html = document.documentElement;

      return {
        hasVerticalScroll: body.scrollHeight > html.clientHeight,
      };
    });

    // If content is shorter than viewport, there should be no vertical scrollbar
    // This catches issues like min-height: 100vh + footer causing unnecessary scroll
    expect(scrollInfo.hasVerticalScroll).toBe(false);
  });

  test('should not use overflow clipping hacks on top-level elements', async ({ page }) => {
    await page.goto('/controllers');
    await page.waitForLoadState('networkidle');

    // Check that html and body don't use overflow clipping to hide scrollbar bugs
    // These are band-aid fixes that hide the real problem
    const overflowStyles = await page.evaluate(() => {
      const html = document.documentElement;
      const body = document.body;
      const htmlStyle = window.getComputedStyle(html);
      const bodyStyle = window.getComputedStyle(body);

      return {
        htmlOverflowX: htmlStyle.overflowX,
        htmlOverflowY: htmlStyle.overflowY,
        bodyOverflowX: bodyStyle.overflowX,
        bodyOverflowY: bodyStyle.overflowY,
      };
    });

    // overflow should be 'visible' or 'auto', not 'hidden' or 'clip'
    const badValues = ['hidden', 'clip'];
    expect(badValues).not.toContain(overflowStyles.htmlOverflowX);
    expect(badValues).not.toContain(overflowStyles.htmlOverflowY);
    expect(badValues).not.toContain(overflowStyles.bodyOverflowX);
    expect(badValues).not.toContain(overflowStyles.bodyOverflowY);
  });
});

test.describe('Data loading', () => {
  test('YAML data is loaded correctly', async ({ page }) => {
    await page.goto('/controllers');

    // Should have entries in the table
    const tableRows = page.locator('.data-table tbody tr');
    const count = await tableRows.count();
    expect(count).toBeGreaterThan(0);

    // Each row should have a name link with entry-link class
    const firstNameLink = tableRows.first().locator('a.data-table-entry-link');
    await expect(firstNameLink).toBeVisible();
  });

  test('entry page shows details from YAML', async ({ page }) => {
    // Navigate to a known entry
    await page.goto('/controllers/falcon-f16v4');

    await expect(page.locator('h1')).toContainText('Falcon F16V4');

    // Should show manufacturer in the header
    await expect(page.locator('text=by PixelController')).toBeVisible();
  });

  test('entry price shows when and where it was read', async ({ page }) => {
    // LCSC-priced IC: quantity tiers + a price_source
    await page.goto('/pixel-ics/sm16703');
    const asOf = page.locator('.price-detail .price-as-of');
    await expect(asOf).toHaveText(/as of \d{4}-\d{2}(-\d{2})? · LCSC C\d+/);
    await expect(page.locator('.price-list li')).not.toHaveCount(0);
  });

  test('prices older than a year are flagged as possibly stale', async ({ page }) => {
    await page.clock.install({ time: new Date('2099-01-01T00:00:00Z') });
    await page.goto('/pixel-ics/sm16703');
    await expect(page.locator('.price-as-of--stale')).toContainText('may have changed');

    // …and get the clock mark in the table's price column
    await page.goto('/pixel-ics');
    await expect(page.locator('.data-table .price-stale-mark').first()).toBeVisible();
  });

  test('commercial systems compare price per pixel', async ({ page }) => {
    await page.goto('/commercial-systems');
    await expect(page.getByRole('columnheader', { name: /Per Pixel/ })).toBeVisible();
    // At least one system has a published price point with a pixel count
    await expect(page.getByRole('cell', { name: /^\$\d/ }).first()).toBeVisible();
  });

  test('commercial systems show an experience tier and a From price', async ({ page }) => {
    await page.goto('/commercial-systems');
    await expect(page.getByRole('columnheader', { name: /Tier/ })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: /From/ })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Plug and play' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Quote only' }).first()).toBeVisible();

    // The entry page shows the tier's label, not its slug
    await page.goto('/commercial-systems/twinkly');
    await expect(page.locator('.detail-value', { hasText: 'Plug and play' }).first()).toBeVisible();
  });

  test('a measured value shows beside the datasheet value, tagged', async ({ page }) => {
    // SK9822 PWM: datasheet 4.6kHz (rev 07), measured 4.7kHz (cpldcpu)
    await page.goto('/pixels/sk9822');
    const pwm = page.locator('.detail-row', {
      has: page.getByText('PWM frequency', { exact: true }),
    });
    await expect(pwm.locator('.spec-tag--datasheet')).toHaveText('Datasheet');
    await expect(pwm.locator('.spec-line', { hasText: 'Datasheet' })).toContainText('4.6kHz');
    const measured = pwm.locator('.spec-line', { hasText: 'Measured' });
    await expect(measured).toContainText('4.7kHz');
    await expect(measured).toContainText('cpldcpu, 2016-12-13');
    await expect(measured.getByRole('link')).toHaveAttribute('href', /cpldcpu\.com/);

    // The table keeps the datasheet value; the gauge mark opens the pair
    await gotoReady(page, '/pixels?cols=name,color.pwm_frequency');
    const row = page.getByRole('row', { name: /SK9822/ }).first();
    await row.getByRole('button', { name: /Measured PWM/ }).click();
    const popover = page.locator('.more-info-popover');
    await expect(popover.locator('.spec-line', { hasText: 'Datasheet' })).toContainText('4.6');
    await expect(popover.locator('.spec-line', { hasText: 'Measured' })).toContainText('4.7');
  });

  test('footer is displayed', async ({ page }) => {
    await page.goto('/');

    // Footer should be visible
    await expect(page.locator('footer')).toBeVisible();
    await expect(page.locator('footer')).toContainText('community resource');
  });
});

test('images say how big they are', async ({ page }) => {
  for (const path of [
    '/',
    '/controllers',
    '/controllers/falcon-f16v4',
    '/search?q=falcon',
    '/compare?e=controllers/falcon-f16v4,controllers/falcon-f16v5',
  ]) {
    await gotoReady(page, path);
    await expect(page.locator('main img').first(), path).toBeAttached();
    expect(await page.locator('main img:not([width][height])').count(), path).toBe(0);
  }
});
