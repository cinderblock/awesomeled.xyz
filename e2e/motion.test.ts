import { test, expect, type Page } from '@playwright/test';
import { gotoReady } from './helpers';

// What `prefers-reduced-motion: reduce` has to stop: everything that moves by
// itself, whether for as long as the page is open or once as something appears,
// and the slide between pages.

/** The hue of the site name in the header, which the rainbow turns */
const hue = (page: Page) =>
  page
    .locator('.site-header .rainbow-letter')
    .first()
    .evaluate((el) => getComputedStyle(el).getPropertyValue('--rainbow-hue'));

/** CSS animations that never end */
const endless = (page: Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity).length
  );

test.describe('Reduced motion', () => {
  test('the rainbow holds still, and follows the setting while the page is open', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoReady(page, '/about');
    const still = await hue(page);
    await page.mouse.move(100, 300);
    await page.mouse.move(400, 300);
    await page.waitForTimeout(500);
    expect(await hue(page)).toBe(still);

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(() => hue(page)).not.toBe(still);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    // One frame may already be on its way
    await page.waitForTimeout(100);
    const stopped = await hue(page);
    await page.waitForTimeout(500);
    expect(await hue(page)).toBe(stopped);
  });

  test('the signals on the system diagram hold still', async ({ page }) => {
    await gotoReady(page, '/system-overview');
    await expect.poll(() => endless(page)).toBeGreaterThan(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => endless(page)).toBe(0);
  });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`what appears on a table page, ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      // Every CSS animation and smooth scroll the page starts, by name
      await page.addInitScript(() => {
        const moved: string[] = [];
        Object.assign(window, { moved });
        document.addEventListener('animationstart', (e) => moved.push(e.animationName), true);
        const scrollTo = Element.prototype.scrollTo;
        Element.prototype.scrollTo = function (this: Element, ...args: unknown[]) {
          const options = args[0] as ScrollToOptions | undefined;
          if (options?.behavior === 'smooth') moved.push('smooth scroll');
          return scrollTo.apply(this, args as Parameters<typeof scrollTo>);
        } as typeof scrollTo;
      });
      await gotoReady(page, '/controllers');
      await page.getByRole('button', { name: /^Filters/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      const moved = () => page.evaluate(() => (window as unknown as { moved: string[] }).moved);
      if (reducedMotion === 'reduce') {
        await page.waitForTimeout(500);
        expect(await moved()).toEqual([]);
      } else {
        await expect
          .poll(moved)
          .toEqual(expect.arrayContaining(['tabSlideDown', 'smooth scroll', 'drawerSlideIn']));
      }
    });

    test(`moving between categories, ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      // Count what each page change animates, at the moment it starts
      await page.addInitScript(() => {
        const counts: number[] = [];
        Object.assign(window, { transitionAnimations: counts });
        const start = document.startViewTransition.bind(document);
        document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
          const transition = start(update);
          void transition.ready.then(() => {
            const animations = document.getAnimations().filter((a) => {
              const effect = a.effect as KeyframeEffect | null;
              return effect?.pseudoElement?.startsWith('::view-transition');
            });
            counts.push(animations.length);
          });
          return transition;
        }) as typeof document.startViewTransition;
      });
      await gotoReady(page, '/fuses');
      await page
        .getByRole('navigation', { name: 'Categories' })
        .getByRole('link', { name: 'Wire' })
        .click();
      await expect(page.locator('h1')).toContainText('Wire');
      const counts = () =>
        page.evaluate(
          () => (window as unknown as { transitionAnimations: number[] }).transitionAnimations
        );
      await expect.poll(async () => (await counts()).length).toBeGreaterThan(0);
      const animated = (await counts()).some((n) => n > 0);
      expect(animated).toBe(reducedMotion === 'no-preference');
    });
  }
});
