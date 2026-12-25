import { test, expect } from '@playwright/test';
import { columnLabels, columnTexts, gotoReady, rowCount } from './helpers';

// The three categories that carry power to the pixels: supplies, fuses and
// wire. These tests name entries by id but assert no figures from them: the
// values are the makers', and corrections are welcome.

test.describe('Power supplies', () => {
  test('the table compares output, power and sealing', async ({ page }) => {
    await gotoReady(page, '/power-supplies');
    await expect(page.locator('h1')).toHaveText('Power Supplies');
    expect(await rowCount(page)).toBeGreaterThan(20);
    const labels = await columnLabels(page);
    for (const label of ['Form', 'Voltage', 'Current', 'Power', 'Efficiency', 'IP Rating', 'Price'])
      expect(
        labels.some((l) => l.startsWith(label)),
        label
      ).toBe(true);
    // Volts, amps and watts, each with its unit set apart from the number
    expect((await columnTexts(page, 'output.voltage')).every((t) => /^\d[\d.]*\s*V$/.test(t))).toBe(
      true
    );
    expect((await columnTexts(page, 'output.power')).every((t) => /W$/.test(t))).toBe(true);
    // Enum values read as words, not slugs
    await expect(page.getByRole('cell', { name: 'Enclosed', exact: true }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Sealed', exact: true }).first()).toBeVisible();
  });

  test('an entry shows where each figure came from, and its price tiers', async ({ page }) => {
    await gotoReady(page, '/power-supplies/mean-well-lrs-350-5');
    await expect(page.locator('h1')).toContainText('Mean Well LRS-350-5');
    await expect(page.getByText('by Mean Well')).toBeVisible();
    const power = page.locator('.detail-row', { has: page.getByText('Power', { exact: true }) });
    await expect(power).toContainText('W');
    await expect(power).toContainText('source');
    await expect(page.locator('.price-list li')).not.toHaveCount(0);
    await expect(page.locator('.price-detail .price-as-of')).toContainText('as of');
    // Plain numbers carry their unit in the label
    await expect(page.getByText('Efficiency (%)', { exact: true })).toBeVisible();
    await expect(page.getByText('Weight (g)', { exact: true })).toBeVisible();
    await expect(page.getByText('Power factor correction', { exact: true })).toBeVisible();
  });

  test('the category explains what to look for', async ({ page }) => {
    await gotoReady(page, '/power-supplies');
    await page.getByText('What to look for').click();
    await expect(page.getByText('Plan for about 80% of the rating')).toBeVisible();
  });
});

test.describe('Fuses', () => {
  test('fuses, holders and blocks share one table, told apart by kind', async ({ page }) => {
    await gotoReady(page, '/fuses');
    await expect(page.locator('h1')).toHaveText('Fuses');
    const kinds = new Set(await columnTexts(page, 'kind'));
    expect([...kinds].sort()).toEqual(['Fuse', 'Fuse block', 'Holder']);
    // A fuse series shows the span of its ratings; holders and blocks show none
    const ratings = await columnTexts(page, 'current_ratings');
    expect(ratings.some((t) => /^\d[\d.]*–\d[\d.]*\s*A$/.test(t))).toBe(true);
    expect(ratings.some((t) => t === '-')).toBe(true);
  });

  test('a fuse block lists its circuits and limits', async ({ page }) => {
    await gotoReady(page, '/fuses/blue-sea-5026');
    await expect(page.locator('h1')).toContainText('5026');
    await expect(page.getByText('Circuits', { exact: true })).toBeVisible();
    await expect(page.getByText('Max total current', { exact: true })).toBeVisible();
  });
});

test.describe('Wire', () => {
  test('every gauge the power plan can ask for is on the list', async ({ page }) => {
    await gotoReady(page, '/wire');
    await expect(page.locator('h1')).toHaveText('Wire');
    const gauges = new Set((await columnTexts(page, 'conductor.gauge')).map(Number));
    for (const awg of [22, 20, 18, 16, 14, 12, 10, 8])
      expect(gauges.has(awg), `${awg} AWG`).toBe(true);
    // Resistance per metre is small: it reads in milliohms
    expect((await columnTexts(page, 'electrical.resistance')).every((t) => /mΩ$/.test(t))).toBe(
      true
    );
  });

  test('an entry says what its resistance figure is', async ({ page }) => {
    await gotoReady(page, '/wire/belden-5300ue');
    await expect(page.getByText('Resistance per metre', { exact: true })).toBeVisible();
    await expect(page.getByText('Gauge (AWG)', { exact: true })).toBeVisible();
  });
});

test.describe('The new categories across the site', () => {
  test('they are in the category tabs and on the home page', async ({ page }) => {
    await gotoReady(page, '/');
    for (const [name, path] of [
      ['Power Supplies', '/power-supplies'],
      ['Fuses', '/fuses'],
      ['Wire', '/wire'],
    ]) {
      await expect(page.locator(`.category-tab[href="${path}"]`)).toHaveText(name);
      await expect(page.locator(`main a[href="${path}"]`).first()).toBeVisible();
    }
  });

  test('search finds a supply by its model number', async ({ page }) => {
    await gotoReady(page, '/search?q=LRS-350-12');
    await expect(
      page.locator('main a[href="/power-supplies/mean-well-lrs-350-12"]').first()
    ).toBeVisible();
  });

  test('each has its static exports and a place in the sitemap', async ({ request }) => {
    for (const category of ['power-supplies', 'fuses', 'wire']) {
      const csv = await request.get(`/${category}.csv`);
      expect(csv.ok(), `${category}.csv`).toBe(true);
      expect((await csv.text()).split('\n').length).toBeGreaterThan(10);
      const json = await request.get(`/${category}.json`);
      expect(json.ok(), `${category}.json`).toBe(true);
    }
    const sitemap = await (await request.get('/sitemap.xml')).text();
    for (const path of ['/power-supplies', '/fuses/blue-sea-5026', '/wire/belden-5300ue'])
      expect(sitemap, path).toContain(`${path}</loc>`);
  });
});
