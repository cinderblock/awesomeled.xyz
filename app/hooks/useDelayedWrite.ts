import { useEffect, useMemo, useRef } from 'react';

/** Whether a click is about to take this tab to another page of the site. */
function opensAnotherPage(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  return !!link?.href && link.target !== '_blank' && link.pathname !== window.location.pathname;
}

/**
 * Write to the URL once typing pauses. `schedule` replaces a write that is
 * still waiting, and `cancel` drops it.
 *
 * Following a link drops it too. A write to the URL is a navigation, and the
 * router gives up the one under way for a newer one: typing and then opening an
 * entry at once left you where you were.
 */
export function useDelayedWrite(delay: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const controls = useMemo(() => {
    const cancel = () => clearTimeout(timer.current);
    const schedule = (write: () => void) => {
      cancel();
      timer.current = setTimeout(write, delay);
    };
    return { schedule, cancel };
  }, [delay]);

  const { cancel } = controls;
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (opensAnotherPage(event)) cancel();
    };
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      cancel();
    };
  }, [cancel]);

  return controls;
}
