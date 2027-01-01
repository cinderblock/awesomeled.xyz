import { test, expect, type Page } from '@playwright/test';
import { gotoReady } from './helpers';

// A letter sheet inside half-inch margins, in CSS pixels
const LANDSCAPE = { width: 960, height: 720 };
const PORTRAIT = { width: 720, height: 960 };

/** How far the widest thing on the page sticks out past the paper. */
const cutOff = (page: Page) =>
  page.evaluate(() => {
    const paper = document.documentElement.clientWidth;
    const edges = [...document.querySelectorAll('main *')]
      .filter((el) => el.checkVisibility() && !el.closest('.sr-only'))
      .map((el) => el.getBoundingClientRect().right);
    return Math.max(0, Math.round(Math.max(...edges) - paper));
  });

test.describe('On paper', () => {
  test('a category table is all there and its controls are not', async ({ page }) => {
    await gotoReady(page, '/pixels?f=color.order:GRB');
    // Printed from further down, where a copy of the column names is stuck to
    // the top of the screen and the real ones are hidden
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, 600));
      await expect(page.locator('.data-table-sticky-header')).toBeVisible({ timeout: 500 });
    }).toPass();

    await page.setViewportSize(LANDSCAPE);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.data-table-sticky-header')).toBeHidden();
    await expect(page.locator('.data-table-container thead')).toBeVisible();
    await expect(page.getByRole('searchbox')).toBeHidden();
    await expect(page.locator('.data-table-tools').first()).toBeHidden();
    await expect(page.locator('.data-table-container input:visible')).toHaveCount(0);
    // Dates, not "15 days ago". Until the table gets to swapping its dates for
    // those words, a cell holds the date itself and nothing to print instead
    const printed = () =>
      page
        .locator('td[data-col="updated"] time')
        .first()
        .evaluate((time) => getComputedStyle(time, '::after').content);
    await expect.poll(printed).toMatch(/^"\d{4}-\d{2}-\d{2}"$/);
    // What the list was narrowed to stays
    await expect(page.locator('.data-table-filter-tag')).toContainText('GRB');
    expect(await cutOff(page)).toBe(0);
  });

  test('a list of cards is printed as a table', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page, '/fuses');
    await expect(page.locator('html')).toHaveAttribute('data-table-layout', 'cards');
    const row = page.locator('.data-table-container tbody tr').first();
    await expect(row).toHaveCSS('display', 'grid');
    await page.emulateMedia({ media: 'print' });
    await expect(row).toHaveCSS('display', 'table-row');
    await expect(page.locator('.data-table-container thead')).toBeVisible();
  });

  test('an entry is two columns of facts without buttons', async ({ page }) => {
    await page.setViewportSize(PORTRAIT);
    await gotoReady(page, '/controllers/falcon-f16v5');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.entry-sections')).toHaveCSS('column-count', '2');
    await expect(page.locator('main .btn:visible')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Use in the designer' })).toBeHidden();
    expect(await cutOff(page)).toBe(0);
  });
});
