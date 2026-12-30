import { test, expect, type Page } from '@playwright/test';
import { gotoReady } from './helpers';

test.describe('Entry page', () => {
  test('field labels are worded, not raw keys with capitals', async ({ page }) => {
    await gotoReady(page, '/microboards/beaglebone-black');
    const labels = (await page.locator('.detail-key--label').allInnerTexts()).map((text) =>
      text.trim()
    );
    expect(labels.length).toBeGreaterThan(5);

    // No YAML key leaks through, and acronyms keep their casing: the page
    // used to capitalize each word of the key ("Gpio Voltage", "Soc", "Cpu").
    // (Which fields the entry has is the database's business, so this checks
    // the wording of whatever is there.)
    for (const label of labels) {
      expect(label).not.toMatch(/_/);
      expect(label).not.toMatch(/\b(Soc|Cpu|Gpio|Usb|Wifi|Isa|Bms|Imu|Ic|Pwm|Dmx)\b/);
      expect(label).toMatch(/^[A-Z0-9]/);
    }
  });

  test('long web addresses read as where they go and fit their card', async ({ page }) => {
    await gotoReady(page, '/microboards/beaglebone-black');
    // Nothing on the page is wider than the window, at desktop or phone width
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      // Polled: the layout takes a moment to settle after the resize
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), {
          message: `at ${width}px`,
        })
        .toBeLessThanOrEqual(0);
    }
  });
});

test.describe('Facts on an entry page', () => {
  const row = (page: Page, card: string, label: string) =>
    page
      .locator('.detail-section', { has: page.getByRole('heading', { name: card, exact: true }) })
      .locator('.detail-row', { has: page.locator('.detail-key', { hasText: label }) });

  test('limits read as one range with its unit, and numbers stay whole', async ({ page }) => {
    await gotoReady(page, '/controllers/falcon-f16v5');
    await expect(row(page, 'Power', 'Voltage').locator('.detail-value')).toHaveText('5–13V');
    const pixels = row(page, 'Outputs', 'Max pixels per output').locator('.detail-value');
    await expect(pixels).toHaveText('1,024');
    const lines = await pixels.evaluate((el) => {
      const range = document.createRange();
      range.selectNode(el.firstChild!);
      return range.getClientRects().length;
    });
    expect(lines).toBe(1);
    // The status is beside the name, once
    const hero = page.locator('.entry-hero-main');
    await expect(hero.getByText(/^active$/i)).toHaveCount(1);
  });

  test('a note stands with the value it explains, not in a row of its own', async ({ page }) => {
    await gotoReady(page, '/pixels/ws2815');
    const labels = await page.locator('.detail-key--label').allInnerTexts();
    expect(labels.filter((label) => /notes$/i.test(label.trim()))).toEqual([]);
    await expect(row(page, 'Electrical', 'Supply voltage')).toContainText(/5V.*regulator/);
  });

  test('a label says what it means when pressed', async ({ page }) => {
    await gotoReady(page, '/pixels/ws2815');
    await page.getByRole('button', { name: 'Bits per pixel: what it means' }).click();
    await expect(page.getByRole('dialog', { name: 'More information' })).toContainText(/bits/i);
  });

  test('nothing sticks out of its card at any width', async ({ page }) => {
    await gotoReady(page, '/pixels/ws2815');
    for (const width of [360, 800, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const spills = () =>
        page.locator('.detail-section').evaluateAll((cards) =>
          cards
            .filter((card) => {
              const { left, right } = card.getBoundingClientRect();
              return [...card.querySelectorAll('dd, dt, li')].some((el) => {
                const box = el.getBoundingClientRect();
                return box.width > 0 && (box.left < left - 1 || box.right > right + 1);
              });
            })
            .map((card) => card.querySelector('h2')!.textContent)
        );
      await expect.poll(spills, { message: `at ${width}px` }).toEqual([]);
    }
  });
});

test('a controller checked to accept no protocol says "None"', async ({ page }) => {
  // The REPLAY plays files from an SD card (inputs.protocols: [])
  await gotoReady(page, '/controllers/replay');
  const row = page
    .locator('.detail-section', { has: page.getByRole('heading', { name: 'Inputs' }) })
    .locator('.detail-row', { hasText: 'Protocols' });
  await expect(row.locator('.detail-value')).toContainText('None');
});

// Datasheet editions (app/lib/datasheet.ts): the primary document and the
// other revisions and translations kept beside it. Which parts have which
// editions is the database's business; these two are long-standing cases.
test.describe('Previous / next entry', () => {
  test('the last entry of a category has no next link', async ({ page, request }) => {
    // The export lists a category in name order, the order entry pages step through
    const { entries } = (await (await request.get('/pixels.json')).json()) as {
      entries: { id: string }[];
    };
    expect(entries.length).toBeGreaterThan(2);
    const [first, last] = [entries[0].id, entries[entries.length - 1].id];

    await gotoReady(page, `/pixels/${last}`);
    const nav = page.locator('.entry-nav-hint');
    await expect(nav.locator('a')).toHaveCount(1);
    await expect(nav.locator('a')).toHaveAttribute(
      'href',
      `/pixels/${entries[entries.length - 2].id}`
    );
    // It used to link to, and `j` used to open, /pixels/undefined
    await expect(page.locator('a[href*="undefined"]')).toHaveCount(0);
    await page.keyboard.press('j');
    await expect(page).toHaveURL(new RegExp(`/pixels/${last}/?$`));

    // The other end, for symmetry: no previous link on the first entry
    await gotoReady(page, `/pixels/${first}`);
    await expect(nav.locator('a')).toHaveCount(1);
    await expect(nav.locator('a')).toHaveAttribute('href', `/pixels/${entries[1].id}`);
    await page.keyboard.press('k');
    await expect(page).toHaveURL(new RegExp(`/pixels/${first}/?$`));
  });
});

test.describe('Datasheet editions', () => {
  test('the Datasheet section lists the editions, primary first', async ({ page }) => {
    // WS2811: WorldSemi's current sheet, plus the original one on Adafruit
    await gotoReady(page, '/pixel-ics/ws2811');
    const list = page.getByRole('list', { name: 'Datasheet editions' });
    const rows = list.getByRole('listitem');
    expect(await rows.count()).toBeGreaterThan(1);

    // Only the first is the primary, and it is the document the hero links
    await expect(list.locator('.datasheet-edition-primary')).toHaveCount(1);
    await expect(rows.first().locator('.datasheet-edition-primary')).toHaveText('Primary');
    const primary = rows.first().locator('.datasheet-edition-link');
    const hero = page.locator('.entry-links a', { hasText: /^Datasheet$/ });
    expect(await primary.getAttribute('href')).toBe(await hero.getAttribute('href'));

    // It is named for what the document says about itself: a version, a
    // language, and a date written YYYY-MM-DD (or a month, or a year)
    const label = (await primary.innerText()).trim();
    expect(label).toMatch(/^V[\d.]+ · English · \d{4}(-\d{2}(-\d{2})?)?$/);

    // Every edition opens a document in a new tab and says where it is hosted
    for (const row of await rows.all()) {
      const link = row.locator('.datasheet-edition-link');
      await expect(link).toHaveAttribute('href', /^https?:\/\//);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(row.locator('.datasheet-edition-where')).not.toBeEmpty();
    }
    // The other editions say who hosts the copy
    await expect(rows.nth(1).locator('.entry-link-record-host')).toHaveText(
      /^(manufacturer|distributor|community)$/
    );
  });

  test('a translation is linked beside a primary in another language', async ({ page }) => {
    // TM1814: Titan Micro published it in Chinese; strip makers translated it
    await gotoReady(page, '/pixel-ics/tm1814');
    const links = page.locator('.entry-links');
    await expect(links.getByRole('link', { name: 'Datasheet (Chinese)' })).toBeVisible();
    // Our mirror of it says so, and which language it is in
    await expect(links.getByRole('link', { name: 'Datasheet (Chinese, our copy)' })).toBeVisible();
    const english = links.getByRole('link', { name: /^Datasheet \(English\b/ });
    await expect(english).toHaveCount(1);

    const rows = page.getByRole('list', { name: 'Datasheet editions' }).getByRole('listitem');
    await expect(rows.first()).toContainText('Chinese (Simplified)');
    await expect(rows.first()).toContainText('Our copy');
    // The translation in the hero is the first English edition in the list
    const firstEnglish = rows.filter({ hasText: 'English' }).first();
    expect(await firstEnglish.locator('.datasheet-edition-link').getAttribute('href')).toBe(
      await english.getAttribute('href')
    );
  });

  test('the list fits a phone, in light and dark', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await gotoReady(page, '/pixel-ics/tm1814');
    const list = page.getByRole('list', { name: 'Datasheet editions' });
    await list.scrollIntoViewIfNeeded();
    for (const theme of ['light', 'dark']) {
      await page.evaluate((name) => {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(name);
      }, theme);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), {
          message: theme,
        })
        .toBeLessThanOrEqual(0);
      // No row is wider than its card, and the text stands out from the card
      const fits = await list.evaluate((ul) => {
        const card = ul.closest('.detail-section')!.getBoundingClientRect();
        return [...ul.querySelectorAll('li')].every((li) => {
          const box = li.getBoundingClientRect();
          return box.left >= card.left && box.right <= card.right + 0.5;
        });
      });
      expect(fits, theme).toBe(true);
      const [text, card] = await list.evaluate((ul) => [
        getComputedStyle(ul.querySelector('.datasheet-edition-notes')!).color,
        getComputedStyle(ul.closest('.detail-section')!).backgroundColor,
      ]);
      expect(text, theme).not.toBe(card);
    }
  });
});
