import { test, expect, type Locator, type Page } from '@playwright/test';
import { gotoReady } from './helpers';

// The /protocols explainer: its animations run by themselves unless the
// reader asked for reduced motion, every figure can be stepped through by
// hand, and the interactive ones answer their controls.

const figure = (page: Page, label: RegExp) =>
  page.locator('figure.proto-figure').filter({ has: page.getByRole('img', { name: label }) });
const status = (fig: Locator) => fig.locator('.proto-status');

test.describe('One protocol', () => {
  test('an entry, its protocol and the list link to each other', async ({ page }) => {
    await gotoReady(page, '/pixels/ws2812');
    // The field, and the row of parts that share the protocol
    const links = page.locator('main a[href="/protocols/ws2811"]');
    await expect(links).toHaveCount(2);
    await links.first().click();
    await expect(page).toHaveURL(/\/protocols\/ws2811$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('WS2811');
    for (const title of ['Timing', 'Frame', 'Parts that take it', 'Works with'])
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    // Labeled by which level is timed: the inverted protocols time the low one
    await expect(page.getByText('High time for a 0')).toBeVisible();
    await page.getByRole('link', { name: 'SK6812', exact: true }).first().click();
    await expect(page).toHaveURL(/\/pixels\/sk6812$/);

    await gotoReady(page, '/protocols');
    await page.locator('#protocol-dmx512').getByRole('link', { name: 'DMX512' }).first().click();
    await expect(page).toHaveURL(/\/protocols\/dmx512$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('DMX512 single-wire');
  });

  test('its compatible controllers are the filtered table', async ({ page }) => {
    await gotoReady(page, '/protocols/apa102');
    const link = page.getByRole('link', { name: /^\d+ controllers/ });
    const count = Number((await link.innerText()).match(/\d+/)![0]);
    await link.click();
    await expect(page).toHaveURL(/\/controllers\?f=linked\.pixels/);
    // At least: the table also shows a data-only controller whose maker lists the part
    await expect
      .poll(() => page.locator('.data-table-container tbody tr').count())
      .toBeGreaterThanOrEqual(count);
  });

  test('comparing two parts says whether they are the same on the wire', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const verdict = page.locator('.proto-checker-verdict');
    await expect(verdict).toHaveText(/^The same on the wire/);
    // Any part, found by typing
    const second = page.getByRole('combobox', { name: 'and this one' });
    await second.click();
    await expect(page.getByRole('option')).not.toHaveCount(1);
    await second.fill('apa102');
    await expect(page.getByRole('option').first()).toHaveText('APA102');
    await second.press('Enter');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(second).toHaveValue('APA102');
    await expect(verdict).toHaveText(/^Different signals/);

    // Leaving without choosing changes nothing
    await second.fill('zzz');
    await expect(page.getByText('Nothing matches “zzz”.')).toBeVisible();
    await second.press('Escape');
    await expect(second).toHaveValue('APA102');
    await second.press('ArrowDown');
    await page.getByRole('option', { name: 'SK9822', exact: true }).click();
    await expect(second).toHaveValue('SK9822');
  });

  test('a protocol nobody has is a not-found page', async ({ page }) => {
    await page.goto('/protocols/no-such-protocol');
    await expect(page).toHaveTitle(/not found/i);
  });
});

test.describe('Pixel protocols page', () => {
  test('is in the header, the footer and the search palette', async ({ page }) => {
    await gotoReady(page, '/');
    await page.getByRole('banner').getByRole('link', { name: 'Protocols' }).click();
    await expect(page).toHaveURL(/\/protocols$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pixel protocols');
    await expect(
      page.locator('footer').getByRole('link', { name: 'Pixel protocols' })
    ).toBeVisible();
    const contents = page.getByRole('navigation', { name: 'On this page' });
    for (const link of await contents.getByRole('link').all()) {
      const target = (await link.getAttribute('href'))!;
      await expect(page.locator(target), `section ${target}`).toHaveCount(1);
    }

    await gotoReady(page, '/about');
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Search Awesome LED' });
    await palette.getByRole('combobox').fill('protocols');
    await palette.getByRole('option', { name: /Pixel protocols/ }).click();
    await expect(page).toHaveURL(/\/protocols$/);
  });

  test('the animations play by themselves and pause when asked', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const chain = figure(page, /down a chain/);
    await chain.scrollIntoViewIfNeeded();
    const first = await status(chain).textContent();
    await expect.poll(() => status(chain).textContent(), { timeout: 10_000 }).not.toBe(first);
    await chain.getByRole('button', { name: 'Pause animation' }).click();
    const paused = await status(chain).textContent();
    await page.waitForTimeout(1200);
    expect(await status(chain).textContent()).toBe(paused);
    await expect(chain.getByRole('button', { name: 'Play animation' })).toBeVisible();
  });

  test('with reduced motion nothing moves until the reader steps or plays', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoReady(page, '/protocols');
    const bits = figure(page, /pulses on the data line/);
    await bits.scrollIntoViewIfNeeded();
    const still = await status(bits).textContent();
    await page.waitForTimeout(1500);
    expect(await status(bits).textContent()).toBe(still);
    await bits.getByRole('button', { name: 'Next bit' }).click();
    await expect(status(bits)).toHaveText(/^Bit 1 of 24/);
    await bits.getByRole('button', { name: 'Next bit' }).click();
    await expect(status(bits)).toHaveText(/^Bit 2 of 24/);
  });

  test('picking a colour sends its bytes', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoReady(page, '/protocols');
    const bits = figure(page, /pulses on the data line/);
    await bits.getByRole('button', { name: 'Teal' }).click();
    await expect(bits.getByRole('button', { name: 'Teal' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(bits.getByRole('img')).toHaveAccessibleName(/teal/);
  });

  test('a stalled sender corrupts the single wire but not the clocked line', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const hiccup = page.locator('figure.proto-figure').filter({ hasText: 'Sender stalls' });
    await expect(status(hiccup)).toHaveText(/single wire now reads \d+ instead of \d+/);
    await hiccup.getByRole('checkbox').uncheck();
    await expect(status(hiccup)).toHaveText(/^Both lines read/);
  });

  test('breaking pixels on a backup-line chain', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const backup = page.locator('figure.proto-figure').filter({ hasText: 'Break pixel 1' });
    // Pixel 3 starts broken and is bridged
    await expect(status(backup)).toHaveText(/switches to the backup input/);
    await backup.getByRole('button', { name: 'Break pixel 4' }).click();
    await expect(status(backup)).toHaveText(/two broken pixels in a row/);
    await backup.getByRole('button', { name: 'Repair pixel 3' }).click();
    await backup.getByRole('button', { name: 'Repair pixel 4' }).click();
    await expect(status(backup)).toHaveText(/^All pixels work/);
  });

  test('SK9822s run an update behind until the reset frame is added', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const chain = figure(page, /clocked pixels in a chain/);
    await chain.getByRole('button', { name: 'SK9822' }).click();
    await expect(chain.getByRole('button', { name: 'SK9822' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(status(chain)).toHaveText(/one update behind/);
    await chain.getByRole('checkbox', { name: 'Reset frame' }).check();
    await expect(status(chain)).toHaveText(/with a reset frame/);
  });

  test('speed comparison updates frame rates and links PJRC 24 MHz research', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const speed = page.locator('figure.proto-speed');
    await expect(status(speed)).toHaveText(/1,000 RGB pixels.*8 MHz clocked/);
    await speed.getByRole('button', { name: '16 MHz' }).click();
    await expect(status(speed)).toHaveText(/16 MHz clocked hits 491 fps/);
    await speed.getByRole('button', { name: '24 MHz' }).click();
    await expect(status(speed)).toHaveText(/144 APA102s/);
    await expect(page.getByRole('link', { name: /Paul Stoffregen.*PJRC/i })).toHaveAttribute(
      'href',
      'https://www.pjrc.com/why-apa102-leds-have-trouble-at-24-mhz/'
    );
  });

  test('leaving datasheets out of the timing comparison', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const chart = page.locator('figure.proto-windows');
    const summary = status(chart);
    const count = async () =>
      Number((await summary.textContent())?.match(/^(\d+) datasheet/)?.[1] ?? NaN);
    const before = await count();
    expect(before).toBeGreaterThan(5);
    const first = chart.getByRole('button', { pressed: true }).first();
    await first.click();
    await expect.poll(count).toBe(before - 1);
    await expect(chart.getByRole('button', { pressed: false })).toHaveCount(1);
  });

  test('every footnote points at an entry in the sources list', async ({ page }) => {
    await gotoReady(page, '/protocols');
    const targets = await page
      .locator('.proto-cite a')
      .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href')))]);
    expect(targets.length).toBeGreaterThan(10);
    // Source ids contain dots ("e1.11-2024"), so match the id attribute, not a #selector
    for (const href of targets)
      await expect(page.locator(`[id="${href!.slice(1)}"]`)).toHaveCount(1);
  });

  test('no console errors, and nothing scrolls sideways on a phone', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 360, height: 800 });
    await gotoReady(page, '/protocols');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    ).toBe(0);
    expect(errors).toEqual([]);
  });
});
