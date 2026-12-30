import { useDeferredValue } from 'react';
import { isHydrating } from './useHydrated';

let cached: number | null = null;
const clientNow = () => (cached ??= Date.now());

/**
 * The client clock, captured once per page load; 0 on the server and during
 * hydration. Lets relative-time UI render deterministically on first paint
 * (matching the server HTML) and swap in wall-clock wording after mount —
 * without impure Date.now() calls in render.
 *
 * The swap is deferred: a table has a date in every row, and changing them all
 * the moment the page is ready kept a phone from answering taps. Whatever shows
 * up after the first page is in place has the clock at once.
 */
export function useNow(): number {
  return useDeferredValue(clientNow(), isHydrating() ? 0 : undefined);
}
