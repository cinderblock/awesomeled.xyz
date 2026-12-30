/** Matches when the reader asked their system for less motion */
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** How code should scroll: smoothly, or in one step for a reader who wants less motion */
export function scrollBehavior(): ScrollBehavior {
  return window.matchMedia(REDUCED_MOTION).matches ? 'auto' : 'smooth';
}
