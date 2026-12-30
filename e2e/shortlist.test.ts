import { test, expect, type Page } from '@playwright/test';
import { gotoReady } from './helpers';

const panel = (page: Page) => page.getByRole('dialog', { name: /to a shortlist$/ });
const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Put lists in storage, as an earlier visit would have. */
async function withLists(page: Page, lists: { name: string; refs: string[] }[]) {
  const stored = lists.map(({ name, refs }, i) => ({
    id: `list${i}`,
    name,
    items: refs.map((ref) => ({ ref, name: ref })),
  }));
  await page.goto('/about');
  await page.evaluate(
    (value) => localStorage.setItem('awesomeled_shortlists', value),
    JSON.stringify(stored)
  );
}

const F16V4 = 'controllers/falcon-f16v4';
const F16V5 = 'controllers/falcon-f16v5';

test.describe('Saving to a shortlist', () => {
  test('from an entry page to a named list, still there on the next visit', async ({ page }) => {
    await gotoReady(page, `/${F16V4}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await panel(page).getByLabel('New shortlist').fill('  Porch,  12 V ');
    await panel(page).getByLabel('New shortlist').press('Enter');

    await expect(panel(page).getByRole('checkbox', { name: /^Porch, 12 V/ })).toBeChecked();
    await panel(page).getByRole('link', { name: 'Open shortlists' }).click();
    await expect(page).toHaveURL(/\/shortlists$/);
    const saved = list(page, 'Porch, 12 V').getByRole('link', { name: /Falcon F16V4/ });
    await expect(saved).toBeVisible();

    await page.reload();
    await expect(saved).toBeVisible();
    await gotoReady(page, `/${F16V4}`);
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  });

  test('a list can be ticked and unticked', async ({ page }) => {
    await withLists(page, [{ name: 'Porch', refs: [F16V5] }]);
    await gotoReady(page, `/${F16V4}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const box = panel(page).getByRole('checkbox', { name: /^Porch/ });
    await expect(box).not.toBeChecked();
    await box.click();
    await expect(box).toBeChecked();
    await expect(panel(page).locator('.shortlist-menu-lists')).toContainText('2 entries');
    await box.click();
    await expect(panel(page).locator('.shortlist-menu-lists')).toContainText('1 entry');
  });

  test('a list with only some of the picks says so, and a click adds the rest', async ({
    page,
  }) => {
    await withLists(page, [{ name: 'Porch', refs: [F16V4] }]);
    await gotoReady(page, `/compare?e=${F16V4},${F16V5}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const box = panel(page).getByRole('checkbox', { name: /^Porch/ });
    await expect(box).toHaveAttribute('aria-checked', 'mixed');
    await box.click();
    await expect(box).toBeChecked();
    await expect(panel(page).locator('.shortlist-menu-lists')).toContainText('2 entries');
  });

  test('the compare tray and the compare page save every pick at once', async ({ page }) => {
    await gotoReady(page, '/controllers?q=falcon');
    await page.getByRole('checkbox', { name: 'Compare Falcon F16V4', exact: true }).check();
    await page.getByRole('checkbox', { name: 'Compare Falcon F16V5', exact: true }).check();
    const tray = page.getByRole('complementary', { name: 'Entries picked for comparison' });
    await tray.getByRole('button', { name: 'Save' }).click();
    await panel(page).getByLabel('New shortlist').fill('Roof');
    await panel(page).getByRole('button', { name: 'Create' }).click();
    await expect(panel(page).getByRole('checkbox', { name: /^Roof/ })).toBeChecked();

    await gotoReady(page, `/compare?e=${F16V4},${F16V5}`);
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeEnabled();
  });

  test('says so when the browser will not keep it', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await gotoReady(page, `/${F16V4}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await panel(page).getByLabel('New shortlist').fill('Porch');
    await panel(page).getByRole('button', { name: 'Create' }).click();
    await expect(page.locator('.toast')).toContainText('Not saved');
    // Nothing to type again
    await expect(panel(page).getByLabel('New shortlist')).toHaveValue('Porch');
  });
});

test.describe('Shortlists page', () => {
  test('explains itself when there are none, and can start one', async ({ page }) => {
    await gotoReady(page, '/shortlists');
    await expect(page.locator('.shortlists-empty')).toContainText('No shortlists yet');
    await page.getByLabel('New shortlist').fill('Hat');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(list(page, 'Hat')).toContainText('Nothing on this list yet');

    await list(page, 'Hat').getByRole('button', { name: 'Add an entry' }).click();
    const search = page.getByRole('dialog', { name: 'Search Awesome LED' });
    await search.getByRole('combobox').fill('falcon f48');
    await search.getByRole('option').first().click();
    await expect(list(page, 'Hat').getByRole('link', { name: /Falcon F48/ })).toBeVisible();
  });

  test('entries can be compared and removed', async ({ page }) => {
    await withLists(page, [{ name: 'Porch', refs: [F16V4, F16V5, 'controllers/no-such-thing'] }]);
    await gotoReady(page, '/shortlists');
    const porch = list(page, 'Porch');
    await expect(porch).toContainText('no longer in the database');
    await porch
      .getByRole('button', { name: 'Remove controllers/no-such-thing from this shortlist' })
      .click();
    await expect(porch.getByRole('listitem')).toHaveCount(2);
    await porch.getByRole('link', { name: 'Compare all' }).click();
    await expect(page.locator('.compare-header-name')).toHaveText(['Falcon F16V4', 'Falcon F16V5']);
  });

  test('a list can be renamed, but not to a name in use', async ({ page }) => {
    await withLists(page, [
      { name: 'Porch', refs: [F16V4] },
      { name: 'Roof', refs: [] },
    ]);
    await gotoReady(page, '/shortlists');
    await list(page, 'Porch').getByRole('button', { name: 'Rename' }).click();
    const box = page.getByRole('textbox', { name: 'New name for Porch' });
    await expect(box).toBeFocused();
    await box.fill('roof');
    await box.press('Enter');
    await expect(page.locator('.toast')).toContainText('You already have “Roof”');
    await box.fill('Garden');
    await box.press('Enter');
    await expect(list(page, 'Garden').getByRole('heading')).toBeFocused();
  });

  test('deleting asks first', async ({ page }) => {
    await withLists(page, [{ name: 'Porch', refs: [F16V4] }]);
    await gotoReady(page, '/shortlists');
    const porch = list(page, 'Porch');
    await porch.getByRole('button', { name: 'Delete' }).click();
    const keep = page.getByRole('button', { name: 'Keep it' });
    await expect(keep).toBeFocused();
    await keep.click();
    await expect(porch).toBeVisible();

    await porch.getByRole('button', { name: 'Delete' }).click();
    const sure = page.getByRole('group', { name: 'Delete Porch?' });
    await sure.getByRole('button', { name: 'Delete' }).click();
    await expect(porch).toHaveCount(0);
    await expect(page.locator('.shortlists-empty')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('awesomeled_shortlists'))).toBeNull();
  });
});
