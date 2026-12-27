import { useCallback, useEffect } from 'react';
import { useHydrated } from '~/hooks/useHydrated';
import { useNarrowScreen } from '~/hooks/useNarrowScreen';
import { DENSITY_PREF, usePref } from '~/lib/prefs';
import type { TableLayout } from './useTableLayout';

export type Density = 'comfortable' | 'compact';

/**
 * How tall table rows are, or how much a card says. A table is dense by
 * default, as in a spreadsheet, and roomy on a phone, where rows are tapped.
 * Cards are the other way around: short on a phone, where they stack up one
 * by one, and full on a wide screen, where they were asked for. Either can be
 * chosen explicitly and the choice is remembered on this device.
 *
 * The density is a `data-density` attribute on <html>, set before first
 * paint by the inline script in root.tsx.
 */
export function useDensity(layout: TableLayout): [Density, () => void] {
  const [pref, setPref] = usePref<Density>(DENSITY_PREF);
  const narrow = useNarrowScreen();
  const automatic: Density = narrow === (layout === 'cards') ? 'compact' : 'comfortable';
  const density: Density = pref === 'compact' || pref === 'comfortable' ? pref : automatic;

  // Neither the saved choice nor the screen width is known while hydrating:
  // leave what the inline script set until they are
  const hydrated = useHydrated();
  useEffect(() => {
    if (hydrated) document.documentElement.dataset.density = density;
  }, [hydrated, density]);

  const toggle = useCallback(() => {
    const next: Density = density === 'compact' ? 'comfortable' : 'compact';
    // Choosing what the screen size would pick anyway goes back to automatic
    setPref(next === automatic ? null : next);
  }, [density, automatic, setPref]);

  return [density, toggle];
}
