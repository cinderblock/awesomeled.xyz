import { toast } from '~/lib/toast';

/**
 * Say so when the browser did not keep a change (storage blocked or full).
 * Someone who thinks a list is saved finds out too late otherwise.
 */
export function reportKept(kept: boolean, message?: string): boolean {
  if (!kept) toast('Not saved: browser storage is blocked or full', 'error', 6000);
  else if (message) toast(message);
  return kept;
}
