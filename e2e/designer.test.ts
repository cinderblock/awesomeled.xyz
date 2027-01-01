import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { test, expect as baseExpect, type Page } from '@playwright/test';

// These tests name parts by id but never assert exact numbers from the
// database: other people correct datasheet values all the time. Exact maths
// is covered by the unit tests (tests/unit), which use synthetic fixtures.

// These flows are long, and the dev server rebuilds the part catalog on every
// page load: leave room for a busy machine.
test.describe.configure({ timeout: 90_000 });
const expect = baseExpect.configure({ timeout: 15_000 });

const DESIGN = 'p=ws2812&x=8&n=500&c=falcon-f16v5&g=xlights';
/** A design with something to say in every slot: warnings, notes, an outdoor check */
const WARNINGS = 'p=apa102&x=2&n=144&c=mb-esp-32s&l=74hc245&k=dupont&m=144&o=1';
/** A shield that fits several dev boards, some of them discontinued */
const ADAPTER = 'p=ws2812&x=8&n=300&c=ad-octows2811-adaptor';

/** The address bar follows the design a moment later: wait for it */
function search(page: Page) {
  return expect.poll(() => new URL(page.url()).search);
}

/** Start every navigation of this page with no saved draft */
async function withoutDraft(page: Page) {
  await page.addInitScript(() => window.localStorage.clear());
}

/** Open the designer and wait until it is interactive */
async function open(page: Page, url = '/designer') {
  await page.goto(url);
  await expect(page.locator('.designer-page[data-ready]')).toBeVisible();
}

function slot(page: Page, id: string) {
  return page.locator(`#slot-${id}`);
}

/** Open a slot's picker and return its panel */
async function openPicker(page: Page, id: string) {
  const toggle = slot(page, id).locator('.designer-slot-toggle');
  // Fixed bars (the site header, the phone's summary bar) cover the viewport's
  // edges: bring the button to the middle before clicking it
  await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await toggle.click();
  const panel = page.locator(`#slot-${id}-panel`);
  await expect(panel).toBeVisible();
  return panel;
}

// WCAG 2.0 / 2.1 / 2.2, levels A and AA, plus axe's best practices: the set
// e2e/a11y.test.ts holds the rest of the site to
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** The rules axe finds broken, one line each; `within` limits the check to one part of the page */
async function a11yViolations(page: Page, within?: string): Promise<string[]> {
  // Anything still fading in is measured half transparent and reads as low
  // contrast: let entrance animations finish first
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
  let builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
  if (within) builder = builder.include(within);
  const results = await builder.analyze();
  return results.violations.map(
    (violation) =>
      `${violation.id} (${violation.nodes.length}): ${violation.help}\n` +
      violation.nodes
        .slice(0, 3)
        .map((node) => `    ${node.target.join(' ')}`)
        .join('\n')
  );
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test.describe('System Designer: building a design', () => {
  test.beforeEach(async ({ page }) => withoutDraft(page));

  test('pixels, layout, controller and source, start to finish', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, '/designer');
    await expect(page.locator('h1')).toContainText('System Designer');
    await expect(page.getByTestId('total-pixels')).toHaveText('0');

    // Pixel type
    const pixels = await openPicker(page, 'g0-pixels');
    // With a keyboard at hand the picker starts in its search box
    await expect(pixels.getByLabel('Search pixel types')).toBeFocused();
    await page.keyboard.type('ws2812');
    await pixels.locator('[data-id="ws2812"]').click();
    await expect(pixels).toBeHidden();
    await expect(slot(page, 'g0-pixels')).toContainText('WS2812');
    // ...and focus returns to the slot when it closes
    await expect(slot(page, 'g0-pixels').locator('.designer-slot-toggle')).toBeFocused();
    await expect(page).toHaveURL(/[?&]p=ws2812(&|$)/);

    // Layout
    await page.getByLabel('Number of strings').fill('8');
    await page.getByLabel('Pixels per string').fill('500');
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');
    await expect(slot(page, 'g0-layout')).toContainText('fps');

    // Controller
    const controllers = await openPicker(page, 'g0-controller');
    await controllers.getByLabel('Search controllers').fill('falcon f16v5');
    await controllers.locator('[data-id="falcon-f16v5"] > button').click();
    await expect(controllers).toBeHidden();
    await expect(slot(page, 'g0-controller')).toContainText('Falcon F16V5');
    await expect(slot(page, 'g0-controller')).toContainText('8 of 16 outputs used');

    // Pattern source
    const sources = await openPicker(page, 'system-source');
    await sources.locator('[data-id="xlights"] > button').click();
    await expect(slot(page, 'system-source')).toContainText('xLights');

    // The link carries the whole design, in the same form the first version wrote
    await search(page).toBe(`?${DESIGN}`);

    // Parts list and diagram follow
    const bom = page.locator('#designer-bom');
    await expect(bom.locator('[data-key="pixel:ws2812@5"]')).toContainText('4,000');
    await expect(bom.locator('[data-key="controller:falcon-f16v5"]')).toContainText('Falcon F16V5');
    await expect(bom.locator('[data-key="source:xlights"]')).toContainText('xLights');
    await expect(page.getByTestId('bom-total')).toContainText('$');
    const diagram = page.locator('#designer-diagram svg.dgm');
    await expect(diagram).toContainText('Falcon F16V5');
    await expect(diagram).toContainText('WS2812');
    await expect(diagram).toContainText('xLights');

    expect(errors).toEqual([]);
  });

  test('the pickers know parts by their other names', async ({ page }) => {
    await open(page, '/designer');
    const pixels = await openPicker(page, 'g0-pixels');
    const search = pixels.getByRole('searchbox', { name: 'Search pixel types' });
    for (const query of ['ws2812b', 'WS2812-B', 'neopixel']) {
      await search.fill(query);
      await expect(pixels.locator('[data-id="ws2812"]'), query).toBeVisible();
    }
    await search.fill('zzzzqqqq');
    await expect(pixels).toContainText('No pixel types match');

    const controllers = await openPicker(page, 'g0-controller');
    await controllers.getByRole('searchbox', { name: 'Search controllers' }).fill('falcon f16 v5');
    await expect(controllers.locator('[data-id="falcon-f16v5"]')).toBeVisible();
  });

  test('number fields can be cleared and retyped', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=4&n=250');
    const perString = page.getByLabel('Pixels per string');
    await perString.fill('');
    // An empty field is not a layout: the design keeps its last valid value
    await expect(page.getByTestId('total-pixels')).toHaveText('1,000');
    await perString.pressSequentially('120');
    await expect(page.getByTestId('total-pixels')).toHaveText('480');
    await perString.blur();
    await expect(perString).toHaveValue('120');
    await expect(page).toHaveURL(/[?&]n=120(&|$)/);
  });

  test('strings of different lengths', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=3&n=100');
    await page.getByRole('button', { name: 'different lengths' }).click();
    const lengths = page.getByLabel('Pixels on each string, separated by commas');
    await expect(lengths).toHaveValue('100, 100, 100');
    await lengths.fill('150, 200, 80');
    await expect(page.getByTestId('total-pixels')).toHaveText('430');
    await expect(page).toHaveURL(/[?&]n=150\.200\.80(&|$)/);
  });

  test('a strip’s pixels per meter count the voltage it loses itself', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=1&n=300&c=&b=20');
    const layout = slot(page, 'g0-layout');
    const feeds = page.locator('.designer-power tr[data-group="0"]');
    await expect(layout.locator('[data-code="strip-density"]')).toBeVisible();
    await expect(feeds).toContainText('the start only');

    const field = layout.getByRole('textbox', { name: 'Pixels per meter' });
    await field.fill('60');
    await search(page).toContain('m=60');
    await expect(layout).toContainText('5 m (16.4 ft)');
    await expect(layout.locator('[data-code="strip-density"]')).toHaveCount(0);
    await expect(feeds).toContainText('lost in the strip');
    await expect(feeds).not.toContainText('the start only');

    // A density on the list is one click, and a second click takes it back
    await layout.getByRole('button', { name: '144 px/m' }).click();
    await expect(field).toHaveValue('144');
    await layout.getByRole('button', { name: '144 px/m' }).click();
    await expect(field).toHaveValue('');
    await search(page).not.toContain('m=');

    // So does clearing the field
    await field.fill('30');
    await search(page).toContain('m=30');
    await field.fill('');
    await expect(field).toHaveAttribute('aria-invalid', 'false');
    await search(page).not.toContain('m=');
    await expect(feeds).toContainText('the start only');
  });

  test('a second pixel group, sharing the controller', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=8&n=100&c=falcon-f16v5');
    await page.getByRole('button', { name: /Add a pixel group/ }).click();
    await expect(page.locator('.designer-group[data-group]')).toHaveCount(2);

    // The new group's pixel picker opens by itself
    const pixels = page.locator('#slot-g1-pixels-panel');
    await expect(pixels).toBeVisible();
    await pixels.locator('[data-id="ws2815"]').click();
    const controllers = await openPicker(page, 'g1-controller');
    await controllers.getByLabel('Search controllers').fill('falcon f16v5');
    await controllers.locator('[data-id="falcon-f16v5"] > button').click();

    // 8 + 1 strings on one 16-output controller, two supply rails
    await expect(slot(page, 'g1-controller')).toContainText('9 of 16 outputs used');
    await expect(slot(page, 'g1-controller')).toContainText('shared with');
    await expect(page.locator('#designer-power [data-rail]')).toHaveCount(2);
    await expect(page.locator('#designer-checks [data-code="mixed-rails"]')).toBeVisible();
    await expect
      .poll(() => new URL(page.url()).searchParams.getAll('p'))
      .toEqual(['ws2812', 'ws2815']);

    await page.getByRole('button', { name: 'Remove Group 2' }).click();
    await expect(page.locator('.designer-group[data-group]')).toHaveCount(1);
    await expect.poll(() => new URL(page.url()).searchParams.getAll('p')).toEqual(['ws2812']);
  });

  test('a driver IC runs at the string voltage you choose', async ({ page }) => {
    await open(page, '/designer?p=ic-ws2811&x=1&n=100');
    const pixelSlot = slot(page, 'g0-pixels');
    await expect(pixelSlot).toContainText('WS2811');
    await expect(pixelSlot).toContainText('driver IC');
    const voltages = pixelSlot.getByRole('group', { name: 'String voltage' });
    await expect(voltages.getByRole('button', { name: '12 V' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await voltages.getByRole('button', { name: '5 V' }).click();
    await expect(page).toHaveURL(/[?&]v=5(&|$)/);
    await expect(page.locator('#designer-power [data-rail="5"]')).toBeVisible();
  });

  test('controllers that work on their own lead the list', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=1&n=300');
    const controllers = await openPicker(page, 'g0-controller');
    const meta = controllers.locator('.designer-options').first().locator('.designer-option-meta');
    await expect(meta.first()).toBeVisible();
    const lines = await meta.allInnerTexts();
    const firstShield = lines.findIndex((line) => line.includes('needs '));
    expect(firstShield).toBeGreaterThan(20);

    // One line says why the prices start over, right before the first of them
    const list = controllers.locator('.designer-options').first();
    const rows = await list.locator('> li').allInnerTexts();
    expect(rows[firstShield]).toBe('These also need a host board, which is not in the price.');
    await expect(list.locator('.designer-options-note')).toHaveCount(1);
  });

  test('an adapter brings its host board into the parts list', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=8&n=300');
    const controllers = await openPicker(page, 'g0-controller');
    // Found by the board it plugs into, not only by its own name
    await controllers.getByLabel('Search controllers').fill('teensy');
    await controllers.locator('[data-id="ad-octows2811-adaptor"] > button').click();

    const controllerSlot = slot(page, 'g0-controller');
    await expect(controllerSlot).toContainText('OctoWS2811 Adaptor');
    await expect(controllerSlot.locator('[data-code="requires-host"]')).toBeVisible();
    await expect(page).toHaveURL(/[?&]c=ad-octows2811-adaptor(&|$)/);

    // The shield and the board under it are two lines of the parts list
    const bom = page.locator('#designer-bom');
    await expect(bom.locator('[data-key="controller:ad-octows2811-adaptor"]')).toContainText(
      'OctoWS2811 Adaptor'
    );
    await expect(bom.locator('[data-key="host:ad-octows2811-adaptor"]')).toContainText('Teensy');
  });

  test('the board under an adapter is yours to choose', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, `/designer?${ADAPTER}`);
    const hostSlot = slot(page, 'g0-host');
    const bomLine = page.locator('#designer-bom [data-key="host:ad-octows2811-adaptor"]');

    // Left alone, the designer names a board still on sale and says there are others
    await expect(hostSlot).toContainText(/one of \d+ boards it fits/);
    await expect(hostSlot.locator('[data-code="retired"]')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('h')).toBe(false);

    const hosts = await openPicker(page, 'g0-host');
    await expect(hosts.locator('.designer-option--selected')).toHaveCount(1);
    await expect(hosts.locator('[data-id="mb-teensy-4-1"]')).not.toHaveClass(
      /designer-option--selected/
    );
    await hosts.locator('[data-id="mb-teensy-4-1"] > button').click();
    await expect(hosts).toBeHidden();

    // The choice is in the link, the slot, the parts list and the diagram
    await search(page).toContain('c=ad-octows2811-adaptor&h=mb-teensy-4-1');
    await expect(hostSlot.locator('.designer-part-name')).toHaveText('Teensy 4.1');
    await expect(hostSlot).not.toContainText('boards it fits');
    await expect(bomLine).toContainText('Teensy 4.1');
    await expect(page.locator('#designer-diagram')).toContainText('on a Teensy 4.1');

    // A discontinued board can be chosen; the slot says so
    await openPicker(page, 'g0-host');
    await expect(hosts.locator('[data-id="mb-teensy-4-1"]')).toHaveClass(
      /designer-option--selected/
    );
    await expect(hosts.locator('[data-id="mb-teensy-3-2"]')).toContainText('discontinued');
    await hosts.locator('[data-id="mb-teensy-3-2"] > button').click();
    await search(page).toContain('h=mb-teensy-3-2');
    await expect(hostSlot.locator('[data-code="retired"]')).toContainText('Teensy 3.2');
    await expect(bomLine).toContainText('Teensy 3.2');

    // The link alone brings the choice back
    await open(page, page.url());
    await expect(slot(page, 'g0-host').locator('.designer-part-name')).toHaveText('Teensy 3.2');

    // Another controller in the slot takes the board with it
    const controllers = await openPicker(page, 'g0-controller');
    await controllers.getByLabel('Search controllers').fill('falcon f16v5');
    await controllers.locator('[data-id="falcon-f16v5"] > button').click();
    await expect(slot(page, 'g0-host')).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.has('h')).toBe(false);
    expect(errors).toEqual([]);
  });

  test('groups sharing an adapter share its board', async ({ page }) => {
    await open(page, `/designer?${ADAPTER}&h=mb-teensy-4-1`);
    await page.getByRole('button', { name: 'Duplicate Group 1' }).click();
    await expect(page.locator('.designer-group[data-group]')).toHaveCount(2);
    // One board, shown with the first group that uses it
    await expect(slot(page, 'g0-host')).toBeVisible();
    await expect(slot(page, 'g1-host')).toHaveCount(0);
    await expect
      .poll(() => new URL(page.url()).searchParams.getAll('h'))
      .toEqual(['mb-teensy-4-1', 'mb-teensy-4-1']);

    const hosts = await openPicker(page, 'g0-host');
    await hosts.locator('[data-id="mb-teensy-4-0"] > button').click();
    await expect
      .poll(() => new URL(page.url()).searchParams.getAll('h'))
      .toEqual(['mb-teensy-4-0', 'mb-teensy-4-0']);
  });

  test('examples load as ordinary links', async ({ page }) => {
    await open(page, '/designer');
    await page.locator('.designer-examples a').first().click();
    await expect(page).toHaveURL(/[?&]p=/);
    await expect(page.getByTestId('total-pixels')).not.toHaveText('0');
    await expect(page.locator('.designer-examples')).toHaveCount(0);
  });
});

test.describe('System Designer: supplies, fuses and wire', () => {
  test.beforeEach(async ({ page }) => withoutDraft(page));

  /** Eight strings on one 5 V rail: several supplies, dozens of fused feeds */
  const BIG = 'p=ws2812&x=8&n=300&c=falcon-f16v5';
  const bomLine = (page: Page, key: string) => page.locator(`#designer-bom [data-key^="${key}"]`);

  test('the power plan names real parts and prices them', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, `/designer?${BIG}`);
    for (const id of ['rail-5-supply', 'system-fuse', 'system-holder', 'system-wire']) {
      await expect(slot(page, id).locator('.designer-part-name').first()).toBeVisible();
      await expect(slot(page, id)).toContainText('designer’s choice');
    }
    // Nothing chosen by hand, so nothing in the link
    const params = new URL(page.url()).searchParams;
    for (const key of ['s', 'fu', 'fh', 'wr']) expect(params.has(key), key).toBe(false);
    // Each is a line of the parts list with a link to its page
    for (const key of ['supply:', 'fuse:', 'holder:', 'wire:']) {
      await expect(bomLine(page, key).first().locator('a').first()).toBeVisible();
    }
    // …and the supply is named in the diagram
    const supply = await slot(page, 'rail-5-supply').locator('.designer-part-name').innerText();
    await expect(page.locator('#designer-diagram')).toContainText(supply);
    expect(errors).toEqual([]);
  });

  test('a supply is yours to choose, and to hand back', async ({ page }) => {
    await open(page, `/designer?${BIG}`);
    const supplySlot = slot(page, 'rail-5-supply');
    const supplies = await openPicker(page, 'rail-5-supply');
    // The designer's own choice is the selected row
    await expect(supplies.locator('.designer-option--selected')).toHaveAttribute('data-id', 'auto');
    // Only supplies for this rail are offered
    await expect(supplies.locator('[data-id="mean-well-lrs-350-5"]')).toBeVisible();
    await expect(supplies.locator('[data-id="mean-well-lrs-350-12"]')).toHaveCount(0);

    await supplies.locator('[data-id="mean-well-lrs-600-5"] > button').click();
    await expect(supplies).toBeHidden();
    await search(page).toContain('s=mean-well-lrs-600-5');
    await expect(supplySlot.locator('.designer-part-name')).toHaveText('Mean Well LRS-600-5');
    await expect(supplySlot).not.toContainText('designer’s choice');
    await expect(bomLine(page, 'supply:mean-well-lrs-600-5')).toContainText('Mean Well LRS-600-5');
    await expect(page.locator('#designer-diagram')).toContainText('LRS-600-5');

    // The link alone brings the choice back
    await open(page, page.url());
    await expect(slot(page, 'rail-5-supply').locator('.designer-part-name')).toHaveText(
      'Mean Well LRS-600-5'
    );

    await openPicker(page, 'rail-5-supply');
    await expect(supplies.locator('.designer-option--selected')).toHaveAttribute(
      'data-id',
      'mean-well-lrs-600-5'
    );
    await supplies.locator('[data-id="auto"] > button').click();
    await expect.poll(() => new URL(page.url()).searchParams.has('s')).toBe(false);
    await expect(slot(page, 'rail-5-supply')).toContainText('designer’s choice');
  });

  test('fuses, their holders and the feed wire are chosen the same way', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, `/designer?${BIG}`);

    const fuses = await openPicker(page, 'system-fuse');
    await fuses.locator('[data-id="eaton-bussmann-atc"] > button').click();
    await search(page).toContain('fu=eaton-bussmann-atc');
    await expect(slot(page, 'system-fuse').locator('.designer-part-name')).toContainText('ATC');
    await expect(bomLine(page, 'fuse:eaton-bussmann-atc:').first()).toContainText('ATC');

    const holders = await openPicker(page, 'system-holder');
    await holders.locator('[data-id="blue-sea-5026"] > button').click();
    await search(page).toContain('fh=blue-sea-5026');
    await expect(slot(page, 'system-holder').locator('.designer-part-name')).toContainText('5026');
    await expect(slot(page, 'system-holder')).toContainText('fuse block');
    await expect(bomLine(page, 'holder:blue-sea-5026')).toContainText('Fuse block');

    const wires = await openPicker(page, 'system-wire');
    await wires.locator('[data-id="ancor-marine-grade-duplex-cable-14-2"] > button').click();
    await search(page).toContain('wr=ancor-marine-grade-duplex-cable-14-2');
    await expect(slot(page, 'system-wire').locator('.designer-part-name')).toHaveText(
      'Ancor Marine Grade Duplex Cable 14/2'
    );
    await expect(slot(page, 'system-wire')).not.toContainText('designer’s choice');
    await expect(bomLine(page, 'wire:ancor-marine-grade-duplex-cable-14-2')).toContainText(/spool/);
    // Every feed now runs in the chosen wire
    await expect(page.locator('#designer-power tr[data-group="0"]').first()).toContainText(
      '14 AWG'
    );

    // The three keys sit together in the link, and open as the same design
    await search(page).toContain(
      'fu=eaton-bussmann-atc&fh=blue-sea-5026&wr=ancor-marine-grade-duplex-cable-14-2'
    );
    await open(page, page.url());
    await expect(slot(page, 'system-holder').locator('.designer-part-name')).toContainText('5026');

    // Back to the designer's own choice, one slot at a time
    for (const [id, key] of [
      ['system-fuse', 'fu'],
      ['system-holder', 'fh'],
      ['system-wire', 'wr'],
    ]) {
      const panel = await openPicker(page, id);
      await panel.locator('[data-id="auto"] > button').click();
      await expect.poll(() => new URL(page.url()).searchParams.has(key), key).toBe(false);
      await expect(slot(page, id)).toContainText('designer’s choice');
    }
    expect(errors).toEqual([]);
  });

  test('parts that don’t go together are flagged where they sit', async ({ page }) => {
    // MINI fuses in an ATO holder, and a 12 V supply in a 5 V design
    await open(
      page,
      `/designer?${BIG}&s=mean-well-lrs-150-12&fu=littelfuse-mini-297&fh=littelfuse-fhac0001`
    );
    await expect(slot(page, 'system-holder').locator('[data-code="holder-type"]')).toBeVisible();
    await expect(page.locator('#designer-checks [data-code="holder-type"]')).toBeVisible();
    await expect(page.locator('#designer-power [data-code="supply-unused"]')).toContainText(
      'Mean Well LRS-150-12'
    );
    // The 5 V rail keeps the designer's choice; the stray supply can be taken out
    await expect(slot(page, 'rail-5-supply')).toContainText('designer’s choice');
    const stray = page.locator('#designer-power .designer-stray li');
    await expect(stray).toContainText('Mean Well LRS-150-12');
    await stray.getByRole('button', { name: /Remove/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.has('s')).toBe(false);
    await expect(page.locator('#designer-power [data-code="supply-unused"]')).toHaveCount(0);
  });

  test('a power part that left the database is reported, and the designer chooses', async ({
    page,
  }) => {
    await open(page, `/designer?${BIG}&s=no-such-supply&fu=no-such-fuse&wr=no-such-wire`);
    await expect(page.locator('#designer-checks [data-code="missing-part"]')).toHaveCount(3);
    await expect(slot(page, 'system-fuse').locator('[data-code="missing-part"]')).toContainText(
      'no-such-fuse'
    );
    await expect(slot(page, 'system-fuse')).toContainText('designer’s choice');
    await expect(slot(page, 'system-wire').locator('[data-code="missing-part"]')).toBeVisible();
    await expect(page.locator('#designer-power .designer-stray li')).toContainText(
      'no-such-supply'
    );
  });

  test('a design started from a supply keeps it until there are pixels to power', async ({
    page,
  }) => {
    await open(page, '/designer?s=mean-well-lrs-350-5&wr=ancor-marine-grade-duplex-cable-16-2');
    const waiting = page.locator('#designer-waiting');
    await expect(waiting.locator('[data-id="mean-well-lrs-350-5"]')).toContainText(
      'Mean Well LRS-350-5'
    );
    await expect(waiting.locator('li')).toHaveCount(2);
    await waiting
      .locator('[data-id="ancor-marine-grade-duplex-cable-16-2"]')
      .getByRole('button', { name: /Remove/ })
      .click();
    await expect(waiting.locator('li')).toHaveCount(1);
    await expect.poll(() => new URL(page.url()).searchParams.has('wr')).toBe(false);

    // With pixels on a 5 V rail, the supply takes its slot
    const pixels = await openPicker(page, 'g0-pixels');
    await pixels.getByLabel('Search pixel types').fill('ws2812');
    await pixels.locator('[data-id="ws2812"]').click();
    await expect(slot(page, 'rail-5-supply').locator('.designer-part-name')).toHaveText(
      'Mean Well LRS-350-5'
    );
    await expect(slot(page, 'rail-5-supply')).not.toContainText('designer’s choice');
    await expect(waiting).toHaveCount(0);
  });
});

test.describe('System Designer: links', () => {
  test.beforeEach(async ({ page }) => withoutDraft(page));

  test('a link made by the first version of the designer still opens', async ({ page }) => {
    await open(page, `/designer?${DESIGN}`);
    await expect(slot(page, 'g0-pixels')).toContainText('WS2812');
    await expect(slot(page, 'g0-controller')).toContainText('Falcon F16V5');
    await expect(slot(page, 'system-source')).toContainText('xLights');
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');
  });

  test('a board the adapter is not listed for is kept, with a warning', async ({ page }) => {
    await open(page, `/designer?${ADAPTER}&h=mb-esp-32s`);
    const hostSlot = slot(page, 'g0-host');
    await expect(hostSlot.locator('.designer-part-name')).toHaveText('ESP-32S');
    await expect(hostSlot.locator('[data-code="host-unlisted"]')).toBeVisible();
    const hosts = await openPicker(page, 'g0-host');
    await expect(hosts.locator('[data-id="mb-esp-32s"]')).toContainText('not listed');
    await search(page).toContain('h=mb-esp-32s');
  });

  test('a host board that left the database is reported, and another stands in', async ({
    page,
  }) => {
    await open(page, `/designer?${ADAPTER}&h=mb-no-such-board`);
    await expect(page.locator('#designer-checks [data-code="missing-part"]')).toContainText(
      'mb-no-such-board'
    );
    await expect(slot(page, 'g0-host').locator('.designer-part-name')).toContainText('Teensy');
  });

  test('a part that left the database is reported, not dropped silently', async ({ page }) => {
    await open(page, '/designer?p=no-such-pixel&x=1&n=10&c=no-such-controller');
    await expect(slot(page, 'g0-pixels')).toContainText('no longer in the database');
    await expect(slot(page, 'g0-controller')).toContainText('no longer in the database');
    await expect(page.locator('#designer-checks [data-code="missing-part"]')).toHaveCount(2);
  });

  test('Copy link puts the design on the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, `/designer?${DESIGN}`);
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('.designer-notice--ok')).toContainText('Link copied');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(`/designer?${DESIGN}`);
  });

  test('a deep link produces no console errors', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, `/designer?${DESIGN}&l=sn74ahct125n&k=pigtails&b=40&o=1&t=Test`);
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');
    expect(errors).toEqual([]);
  });
});

test.describe('System Designer: checks', () => {
  test.beforeEach(async ({ page }) => withoutDraft(page));

  test('power warnings scale with pixel count', async ({ page }) => {
    const checks = page.locator('#designer-checks');

    // 30 RGB pixels stay under ~20 W whatever the exact datasheet current
    await open(page, '/designer?p=ws2812&x=1&n=30');
    await expect(page.getByTestId('total-pixels')).toHaveText('30');
    await expect(checks.locator('[data-code="power-advisory"]')).toHaveCount(0);
    await expect(checks.locator('[data-code="power-strong"]')).toHaveCount(0);

    // 150 pixels: tens of watts -> advisory
    await open(page, '/designer?p=ws2812&x=1&n=150');
    await expect(checks.locator('[data-code="power-advisory"]')).toContainText('20 W');
    await expect(checks.locator('[data-code="power-strong"]')).toHaveCount(0);

    // 4,000 pixels: far beyond 200 W -> strong warning, and injection guidance
    await open(page, '/designer?p=ws2812&x=8&n=500');
    await expect(checks.locator('[data-code="power-strong"]')).toContainText('serious power');
    await expect(checks.locator('[data-code="injection"]')).toBeVisible();
    await expect(page.locator('#designer-power')).toContainText('Fuse each feed');
  });

  test('designing for lower brightness shrinks the supply, not the warning', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=8&n=500');
    const supply = page.locator('#designer-power [data-rail="5"]');
    const before = await supply.textContent();
    await page.getByLabel('Design brightness in percent').fill('25');
    await expect(page).toHaveURL(/[?&]b=25(&|$)/);
    await expect(supply).not.toHaveText(before ?? '');
    await expect(page.locator('#designer-checks [data-code="power-strong"]')).toBeVisible();
  });

  test('a clocked pixel on a data-only controller is an error', async ({ page }) => {
    await open(page, '/designer?p=apa102&x=1&n=100&c=baldrick-17');
    await expect(slot(page, 'g0-controller').locator('[data-code="clock-line"]')).toBeVisible();
    await expect(page.locator('.designer-status--error')).toContainText('problem');

    // The picker keeps what can't work out of the way, but explains it on request
    const controllers = await openPicker(page, 'g0-controller');
    await controllers.getByRole('button', { name: /that can’t/ }).click();
    await expect(
      controllers.locator('.designer-options--unfit .designer-option').first()
    ).toBeVisible();
  });

  test('a controller that accepts no protocol takes only software its maker names', async ({
    page,
  }) => {
    // The REPLAY plays files xLights and Jinx export; nothing can stream to it
    await open(page, '/designer?p=ws2812&x=1&n=100&c=replay');
    const sources = await openPicker(page, 'system-source');
    const xlights = sources.locator('[data-id="xlights"]');
    await expect(xlights).toContainText('listed by the maker');
    await expect(sources.locator('.designer-picker-hint')).toHaveCount(0);
    await xlights.locator('> button').click();
    await expect(slot(page, 'system-source')).toContainText('xLights');
  });

  test('a 3.3 V board driving 5 V pixels asks for a level shifter', async ({ page }) => {
    await open(page, '/designer?p=apa102&x=2&n=144&c=mb-esp-32s');
    const shifterSlot = slot(page, 'g0-shifter');
    await expect(shifterSlot.locator('[data-code="level-shift"]')).toBeVisible();

    const shifters = await openPicker(page, 'g0-shifter');
    await shifters.locator('[data-id="sn74ahct125n"] > button').click();
    await expect(shifterSlot.locator('[data-code="level-shift"]')).toHaveCount(0);
    await expect(shifterSlot).toContainText('SN74AHCT125N');
    await expect(page).toHaveURL(/[?&]l=sn74ahct125n(&|$)/);
    await expect(page.locator('#designer-bom [data-key="shifter:sn74ahct125n"]')).toBeVisible();
    await expect(page.locator('#designer-diagram svg.dgm')).toContainText('SN74AHCT125N');
  });

  test('a shifter that can’t do the job is flagged and listed last', async ({ page }) => {
    // 74HC245 has plain CMOS inputs: at 5 V it needs 3.5 V to read a high
    await open(page, '/designer?p=apa102&x=2&n=144&c=mb-esp-32s&l=74hc245');
    const shifterSlot = slot(page, 'g0-shifter');
    await expect(shifterSlot.locator('[data-code="shifter-threshold"]')).toContainText('3.3 V');

    const shifters = await openPicker(page, 'g0-shifter');
    // Deselect it: the list goes back to its own order
    await shifters.locator('[data-id="74hc245"] > button').click();
    await openPicker(page, 'g0-shifter');
    const order = await shifters
      .locator('.designer-option')
      .evaluateAll((items) => items.map((item) => item.getAttribute('data-id')));
    expect(order.indexOf('sn74ahct125n')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('sn74ahct125n')).toBeLessThan(order.indexOf('74hc245'));
    expect(order.indexOf('sn74ahct125n')).toBeLessThan(order.indexOf('txs0108e'));
    // A translator for chip-to-chip links reads 3.3 V fine but can't drive the cable
    await expect(shifters.locator('[data-id="txs0108e"]')).toContainText('too weak');
  });

  test('software that can’t be confirmed for a controller says why', async ({ page }) => {
    // A dev board's protocols depend on the firmware flashed onto it
    await open(page, '/designer?p=ws2812&x=1&n=150&c=mb-esp-32s');
    const sources = await openPicker(page, 'system-source');
    await expect(sources.locator('.designer-picker-hint')).toContainText('ESP-32S');
    await expect(sources.locator('.designer-picker-hint')).toContainText('firmware');
  });

  test('a long picker scrolls by itself, with its search on top', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await slot(page, 'g0-controller').locator('.designer-slot-toggle').click();
    const picker = page.locator('#slot-g0-controller-panel .designer-picker');
    expect((await picker.boundingBox())!.height).toBeLessThan(844 * 0.75);
    await picker.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const field = picker.getByRole('searchbox', { name: 'Search controllers' });
    await expect(field).toBeInViewport();

    // Sorting is a choice of three, not a menu
    const names = () => picker.locator('.designer-option-name').allInnerTexts();
    const byPrice = await names();
    await picker.getByRole('button', { name: 'Name', exact: true }).click();
    await expect.poll(names).not.toEqual(byPrice);
  });

  test('outdoors, connectors are checked for sealing', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=2&n=100&k=dupont');
    const connectorSlot = slot(page, 'g0-connector');
    await expect(connectorSlot.locator('[data-code="connector-ip"]')).toHaveCount(0);
    await page.getByLabel('Installed outdoors').check();
    await expect(page).toHaveURL(/[?&]o=1(&|$)/);
    await expect(connectorSlot.locator('[data-code="connector-ip"]')).toBeVisible();
  });

  test('clicking a check jumps to the slot it is about', async ({ page }) => {
    await open(page, '/designer?p=apa102&x=1&n=100&c=baldrick-17');
    await page.locator('#designer-checks [data-code="clock-line"] button').click();
    await expect(slot(page, 'g0-controller')).toBeInViewport();
  });
});

test.describe('System Designer: saving and sharing', () => {
  test('a design is offered again after leaving, and Start over can be undone', async ({
    page,
  }) => {
    await open(page, '/designer');
    await page.evaluate(() => window.localStorage.clear());
    await open(page, `/designer?${DESIGN}`);
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');

    // A bare link starts empty and offers the draft instead of applying it
    await open(page, '/designer');
    await expect(page.getByTestId('total-pixels')).toHaveText('0');
    await expect(page.getByTestId('draft-notice')).toBeVisible();
    await page.getByRole('button', { name: 'Continue it' }).click();
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');
    await expect(page).toHaveURL(/[?&]c=falcon-f16v5/);

    // Start over clears it, with a way back
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByTestId('total-pixels')).toHaveText('0');
    await search(page).toBe('');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');
  });

  test('a downloaded SVG opens as the same design', async ({ page }) => {
    await withoutDraft(page);
    await open(page, `/designer?${DESIGN}&t=Round+trip`);
    await expect(page).toHaveTitle('Round trip · System Designer - Awesome LED');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download SVG' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('round-trip.svg');
    const path = await download.path();
    const svg = readFileSync(path, 'utf8');
    expect(svg).toContain('<svg');
    expect(svg).toContain('id="awesomeled-design"');
    expect(svg).toContain('Falcon F16V5');
    // Self-contained: nothing is loaded from the site
    expect(svg).not.toMatch(/href="\/database-images/);

    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByTestId('total-pixels')).toHaveText('0');
    await page.getByLabel('Open a design from a downloaded SVG or PNG').setInputFiles(path);
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');
    await expect(slot(page, 'g0-controller')).toContainText('Falcon F16V5');
    await expect(page.getByLabel('Design name')).toHaveValue('Round trip');
  });

  test('a downloaded PNG opens as the same design', async ({ page }) => {
    await withoutDraft(page);
    await open(page, `/designer?${DESIGN}`);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('led-system.png');
    const path = await download.path();
    const png = readFileSync(path);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.includes(Buffer.from('awesomeled-design'))).toBe(true);
    // A real picture, not an empty canvas
    expect(png.length).toBeGreaterThan(5000);

    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByTestId('total-pixels')).toHaveText('0');
    await page.getByLabel('Open a design from a downloaded SVG or PNG').setInputFiles(path);
    await expect(page.getByTestId('total-pixels')).toHaveText('4,000');
    await expect(slot(page, 'system-source')).toContainText('xLights');
  });

  test('a file that is not a design is refused with a reason', async ({ page }) => {
    await withoutDraft(page);
    await open(page, '/designer');
    await page.getByLabel('Open a design from a downloaded SVG or PNG').setInputFiles({
      name: 'drawing.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'
      ),
    });
    await expect(page.locator('.designer-notice--error')).toContainText('No design found');
  });

  test('the parts list exports as CSV and Markdown', async ({ page, context }) => {
    await withoutDraft(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, `/designer?${DESIGN}`);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('led-system-parts.csv');
    const csv = readFileSync(await download.path(), 'utf8');
    expect(csv.split('\r\n')[0]).toContain('\uFEFFSection,Category,Part');
    expect(csv).toContain('Falcon F16V5');
    expect(csv).toContain('/controllers/falcon-f16v5');

    await page.getByRole('button', { name: 'Copy as Markdown' }).click();
    await expect(page.locator('#designer-bom .designer-feedback')).toContainText('Copied');
    const markdown = await page.evaluate(() => navigator.clipboard.readText());
    expect(markdown).toContain('| Qty | Part | Category | Unit | Total |');
    expect(markdown).toContain('[WS2812]');
    expect(markdown).toContain(`/designer?${DESIGN}`);
  });

  test('on paper the design is there and the controls are not', async ({ page }) => {
    await open(page, `/designer?${DESIGN}&gn=Roof+line&t=Garage+roof`);
    await page.emulateMedia({ media: 'print' });

    // The name field is a control; the name itself heads the page
    await expect(page.locator('.designer-toolbar')).toBeHidden();
    await expect(page.locator('.designer-print-title')).toHaveText('Garage roof');
    await expect(page.locator('.designer-group-name')).toHaveValue('Roof line');
    // Chosen parts stay; optional slots left empty take no space
    await expect(slot(page, 'g0-controller')).toBeVisible();
    await expect(slot(page, 'g0-controller').locator('.designer-slot-toggle')).toBeHidden();
    await expect(slot(page, 'g0-connector')).toBeHidden();
    await expect(page.locator('#designer-power')).toBeVisible();
    await expect(page.locator('#designer-bom [data-key="controller:falcon-f16v5"]')).toBeVisible();
    await expect(page.locator('#designer-bom').getByRole('button')).toHaveCount(0);
    await expect(page.locator('#designer-diagram svg.dgm')).toBeVisible();
  });
});

test.describe('System overview', () => {
  test('leads into the designer, and the designer leads back', async ({ page }) => {
    await withoutDraft(page);
    await page.goto('/system-overview');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await page.getByRole('link', { name: 'Design your own system' }).click();
    await expect(page).toHaveURL(/\/designer$/);
    await expect(page.locator('h1')).toContainText('System Designer');
    await page.getByRole('link', { name: /See how the parts fit together/ }).click();
    await expect(page).toHaveURL(/\/system-overview$/);
  });

  test('shows power supplies, fuses, and wire, by mouse, keyboard, and screen reader', async ({
    page,
  }) => {
    await page.goto('/system-overview');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    const diagram = page.locator('.led-system-diagram');
    const node = (name: string) =>
      diagram.getByRole('link', { name: new RegExp(`^${name} \\d+ entries$`) });
    // In both views: every system needs power
    for (const view of ['simple', 'advanced']) {
      for (const name of ['Power Supplies', 'Fuses', 'Wire']) {
        await expect(node(name), view).toBeVisible();
        await expect(node(name), view).not.toHaveClass(/dimmed/);
      }
      if (view === 'simple') await page.getByRole('switch', { name: 'Advanced view' }).click();
    }

    await page.mouse.move(0, 0); // or scrolling puts another part under it
    // The current's way through is lit from whichever part has the focus
    const lit = diagram.locator('.connection-line--highlighted');
    await node('Power Supplies').focus();
    await expect(lit).toHaveCount(1);
    await page.keyboard.press('Tab');
    await expect(node('Fuses')).toBeFocused();
    await expect(lit).toHaveCount(2);
    await page.keyboard.press('Tab');
    await expect(node('Wire')).toBeFocused();
    await expect(lit).toHaveCount(3); // from the fuse, and on to the electronics and the pixels

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/wire$/);
  });

  test('on a phone its diagram scrolls sideways, and the keyboard can reach it', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/system-overview');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await expect(page.locator('.diagram-scroll')).toHaveAttribute('tabindex', '0');
    // Each row says what it is before anyone scrolls
    for (const label of ['Power', 'Complete Solutions']) {
      const box = await page.locator('.diagram-zone-label', { hasText: label }).boundingBox();
      expect((box?.x ?? Infinity) + (box?.width ?? 0), label).toBeLessThan(390);
    }
    expect(await a11yViolations(page)).toEqual([]);
  });
});

for (const theme of ['light', 'dark'] as const) {
  test.describe(`System Designer: accessibility, ${theme} theme`, () => {
    test.beforeEach(async ({ context }) => {
      await context.addInitScript((value) => {
        window.localStorage.clear();
        window.localStorage.setItem('theme', value);
      }, theme);
    });

    test('a design with warnings, and each picker open', async ({ page }) => {
      test.slow();
      await open(page, `/designer?${WARNINGS}`);
      expect(await a11yViolations(page)).toEqual([]);
      for (const id of [
        'g0-pixels',
        'g0-controller',
        'g0-shifter',
        'g0-connector',
        'system-source',
        'rail-5-supply',
        'system-fuse',
        'system-holder',
        'system-wire',
      ]) {
        await openPicker(page, id);
        expect(await a11yViolations(page, `#slot-${id}`), `with the ${id} picker open`).toEqual([]);
      }
    });

    test('an adapter design with the host board picker open, on a phone too', async ({ page }) => {
      test.slow();
      // A discontinued board, so the slot carries a warning as well
      await open(page, `/designer?${ADAPTER}&h=mb-teensy-3-2&g=xlights`);
      await openPicker(page, 'g0-host');
      expect(await a11yViolations(page, '#slot-g0-host'), 'with the host picker open').toEqual([]);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.locator('#slot-g0-host-panel')).toBeVisible();
      expect(await a11yViolations(page), 'on a phone').toEqual([]);
    });

    test('chosen power parts that don’t fit, and parts waiting for pixels', async ({ page }) => {
      test.slow();
      await open(
        page,
        `/designer?${DESIGN}&s=mean-well-lrs-600-5&s=mean-well-lrs-150-12&fu=littelfuse-mini-297&fh=littelfuse-fhac0001&wr=alpha-wire-3051`
      );
      await expect(slot(page, 'system-holder').locator('[data-code="holder-type"]')).toBeVisible();
      expect(await a11yViolations(page, '#designer-power')).toEqual([]);
      await page.setViewportSize({ width: 390, height: 844 });
      await openPicker(page, 'system-wire');
      expect(await a11yViolations(page, '#designer-power'), 'on a phone').toEqual([]);
      await open(page, '/designer?s=mean-well-lrs-350-5&fu=littelfuse-atof-287');
      await expect(page.locator('#designer-waiting li')).toHaveCount(2);
      expect(await a11yViolations(page, '#designer-power'), 'waiting for pixels').toEqual([]);
    });

    test('a full design on a phone, where the diagram scrolls', async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page, `/designer?${DESIGN}`);
      // While it scrolls sideways the diagram's box is a tab stop
      await expect(page.locator('.designer-diagram-scroll')).toHaveAttribute('tabindex', '0');
      expect(await a11yViolations(page)).toEqual([]);
    });
  });
}

test.describe('Entry pages', () => {
  test.beforeEach(async ({ page }) => withoutDraft(page));

  test('a part page starts a design with that part in its slot', async ({ page }) => {
    await page.goto('/controllers/falcon-f16v5');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await page.getByRole('link', { name: 'Use in the designer' }).click();
    await expect(page.locator('.designer-page[data-ready]')).toBeVisible();
    await expect(slot(page, 'g0-controller')).toContainText('Falcon F16V5');
    await search(page).toContain('c=falcon-f16v5');
  });

  test('an adapter the designer can place links in; categories it has no slot for do not', async ({
    page,
  }) => {
    await page.goto('/adapters/octows2811-adaptor');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await expect(page.getByRole('link', { name: 'Use in the designer' })).toHaveAttribute(
      'href',
      '/designer?c=ad-octows2811-adaptor'
    );
    await page.goto('/drive-libraries/fastled');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Use in the designer' })).toHaveCount(0);
  });

  test('supplies, fuses, holders and wire each open in their own slot', async ({ page }) => {
    for (const [path, href] of [
      ['/power-supplies/mean-well-lrs-350-5', '/designer?s=mean-well-lrs-350-5'],
      ['/fuses/littelfuse-atof-287', '/designer?fu=littelfuse-atof-287'],
      ['/fuses/blue-sea-5026', '/designer?fh=blue-sea-5026'],
      ['/wire/belden-5200ue', '/designer?wr=belden-5200ue'],
    ]) {
      await page.goto(path);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      await expect(page.getByRole('link', { name: 'Use in the designer' })).toHaveAttribute(
        'href',
        href
      );
    }
    await page.getByRole('link', { name: 'Use in the designer' }).click();
    await expect(page.locator('.designer-page[data-ready]')).toBeVisible();
    await expect(page.locator('#designer-waiting [data-id="belden-5200ue"]')).toBeVisible();
  });
});

test.describe('System Designer: on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test.beforeEach(async ({ page }) => withoutDraft(page));

  test('the whole flow works and the page never scrolls sideways', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, '/designer');

    const pixels = await openPicker(page, 'g0-pixels');
    await pixels.locator('[data-id="sk6812"]').tap();
    await page.getByLabel('Number of strings').fill('4');
    await page.getByLabel('Pixels per string').fill('300');

    const controllers = await openPicker(page, 'g0-controller');
    await controllers
      .locator('.designer-option:not(.designer-option--unfit) > button')
      .first()
      .tap();
    await expect(slot(page, 'g0-controller').locator('.designer-part-name')).toBeVisible();

    // The summary bar keeps the totals in reach and jumps to the checks
    const bar = page.locator('.designer-mobile-bar');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('1,200');
    await bar.tap();
    await expect(page.locator('#designer-checks')).toBeInViewport();

    // Nothing of the designer's may stick out of its own column. Measured
    // against the designer's box rather than the screen, so a too-wide site
    // header can't fail this test — and can't hide a too-wide table either.
    // (The diagram scrolls sideways inside its own box, and the summary bar
    // is pinned to the screen edges; both by design.)
    for (const id of ['designer-power', 'designer-bom', 'designer-diagram']) {
      await page.locator(`#${id}`).scrollIntoViewIfNeeded();
      const sticking = await page.evaluate(() => {
        const frame = document.querySelector('.designer-page')!.getBoundingClientRect();
        const out: string[] = [];
        for (const el of document.querySelectorAll('.designer-page *')) {
          if (el.closest('.designer-diagram-scroll, .designer-mobile-bar')) continue;
          const box = el.getBoundingClientRect();
          if (box.width > 0 && (box.right > frame.right + 1 || box.left < frame.left - 1)) {
            out.push(`${el.tagName.toLowerCase()}.${String(el.getAttribute('class'))}`);
          }
        }
        return out.slice(0, 5);
      });
      expect(sticking, `sticking out of the page with #${id} in view`).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test('the host board is chosen by touch, and its picker fits the screen', async ({ page }) => {
    await open(page, `/designer?${ADAPTER}`);
    const hosts = await openPicker(page, 'g0-host');
    const sticking = await hosts.evaluate((panel) => {
      const frame = document.querySelector('.designer-page')!.getBoundingClientRect();
      return [...panel.querySelectorAll('*')]
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && (box.right > frame.right + 1 || box.left < frame.left - 1);
        })
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.getAttribute('class'))}`)
        .slice(0, 5);
    });
    expect(sticking).toEqual([]);
    await hosts.locator('[data-id="mb-teensy-4-1"] > button').tap();
    await expect(hosts).toBeHidden();
    await search(page).toContain('h=mb-teensy-4-1');
    await expect(slot(page, 'g0-host').locator('.designer-part-name')).toHaveText('Teensy 4.1');
  });

  test('a supply and a wire are chosen by touch, and their pickers fit the screen', async ({
    page,
  }) => {
    await open(page, '/designer?p=ws2812&x=8&n=300&c=falcon-f16v5');
    for (const [id, part, key] of [
      ['rail-5-supply', 'mean-well-lrs-600-5', 's'],
      ['system-wire', 'ancor-marine-grade-duplex-cable-14-2', 'wr'],
    ]) {
      const panel = await openPicker(page, id);
      const sticking = await panel.evaluate((el) => {
        const frame = document.querySelector('.designer-page')!.getBoundingClientRect();
        return [...el.querySelectorAll('*')]
          .filter((node) => {
            const box = node.getBoundingClientRect();
            return box.width > 0 && (box.right > frame.right + 1 || box.left < frame.left - 1);
          })
          .map((node) => `${node.tagName.toLowerCase()}.${String(node.getAttribute('class'))}`)
          .slice(0, 5);
      });
      expect(sticking, `sticking out of the ${id} picker`).toEqual([]);
      const option = panel.locator(`[data-id="${part}"] > button`);
      await option.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await option.tap();
      await expect(panel).toBeHidden();
      await search(page).toContain(`${key}=${part}`);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('Escape closes an open picker', async ({ page }) => {
    await open(page, '/designer?p=ws2812&x=1&n=60');
    const controllers = await openPicker(page, 'g0-controller');
    await controllers.getByLabel('Search controllers').press('Escape');
    await expect(controllers).toBeHidden();
  });
});
