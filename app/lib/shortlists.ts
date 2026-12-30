/**
 * Named shortlists: sets of entries someone keeps under a name ("Porch, 12 V")
 * to come back to. They live in localStorage and nowhere else: no account and
 * no server.
 *
 * A comparison is the short-lived cousin (lib/compare.ts): one unnamed set of
 * at most four. A shortlist has no limit.
 */

import { splitRef, type CompareItem } from './compare';
import { getPref, setPref, usePref } from './prefs';

export const SHORTLISTS_PREF = 'awesomeled_shortlists';
export const SHORTLIST_NAME_MAX = 60;

export interface Shortlist {
  id: string;
  name: string;
  items: CompareItem[];
}

/** A name as it is kept: single spaces, none around, not endless. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, SHORTLIST_NAME_MAX).trim();
}

/** The list with this name. Case makes no difference: two would look alike. */
export function findByName(lists: Shortlist[], name: string): Shortlist | undefined {
  const wanted = cleanName(name).toLowerCase();
  return lists.find((list) => list.name.toLowerCase() === wanted);
}

/** How many of these entries the list has: a checkbox's three states. */
export function coverage(list: Shortlist, items: CompareItem[]): 'all' | 'some' | 'none' {
  const held = items.filter(({ ref }) => list.items.some((item) => item.ref === ref)).length;
  if (held === 0) return 'none';
  return held === items.length ? 'all' : 'some';
}

// ---- Changes, as plain functions from lists to lists ------------------------

/** Add entries to the end of a list, leaving out those it already has. */
export function withItems(lists: Shortlist[], id: string, items: CompareItem[]): Shortlist[] {
  return lists.map((list) =>
    list.id === id ? { ...list, items: cleanItems([...list.items, ...items]) } : list
  );
}

export function withoutItems(lists: Shortlist[], id: string, refs: string[]): Shortlist[] {
  return lists.map((list) =>
    list.id === id
      ? { ...list, items: list.items.filter((item) => !refs.includes(item.ref)) }
      : list
  );
}

function cleanItems(value: unknown): CompareItem[] {
  if (!Array.isArray(value)) return [];
  const items = new Map<string, CompareItem>();
  for (const item of value as (Partial<CompareItem> | null)[]) {
    const ref = item?.ref;
    if (typeof ref !== 'string' || !splitRef(ref) || items.has(ref)) continue;
    const name = item?.name;
    items.set(ref, { ref, name: typeof name === 'string' && name ? name : ref });
  }
  return [...items.values()];
}

/** What storage holds, minus anything that is not a shortlist. */
export function cleanLists(value: unknown): Shortlist[] {
  if (!Array.isArray(value)) return [];
  const lists: Shortlist[] = [];
  for (const list of value as (Partial<Shortlist> | null)[]) {
    if (typeof list?.id !== 'string' || typeof list.name !== 'string') continue;
    const { id } = list;
    const name = cleanName(list.name);
    if (!name || lists.some((other) => other.id === id)) continue;
    lists.push({ id, name, items: cleanItems(list.items) });
  }
  return lists;
}

// ---- The stored lists -------------------------------------------------------
// Each change starts from what storage holds now, not from what is on screen:
// another tab may have changed it. Each returns whether the browser kept it.

/** The lists right now (outside React). */
export function getShortlists(): Shortlist[] {
  return cleanLists(getPref(SHORTLISTS_PREF));
}

function store(lists: Shortlist[]): boolean {
  return setPref(SHORTLISTS_PREF, lists.length > 0 ? lists : null);
}

/** Start a list. A name already in use adds to that list instead. */
export function createShortlist(name: string, items: CompareItem[] = []): boolean {
  const lists = getShortlists();
  const existing = findByName(lists, name);
  if (existing) return store(withItems(lists, existing.id, items));
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return store([...lists, { id, name: cleanName(name), items: cleanItems(items) }]);
}

export function addToShortlist(id: string, items: CompareItem[]): boolean {
  return store(withItems(getShortlists(), id, items));
}

export function removeFromShortlist(id: string, refs: string[]): boolean {
  return store(withoutItems(getShortlists(), id, refs));
}

export function renameShortlist(id: string, name: string): boolean {
  return store(
    getShortlists().map((list) => (list.id === id ? { ...list, name: cleanName(name) } : list))
  );
}

export function deleteShortlist(id: string): boolean {
  return store(getShortlists().filter((list) => list.id !== id));
}

const NONE: Shortlist[] = [];

/** The lists, reactive. Empty on the server and during hydration. */
export function useShortlists(): Shortlist[] {
  const [raw] = usePref<unknown>(SHORTLISTS_PREF);
  return raw == null ? NONE : cleanCached(raw);
}

// usePref hands back the same parsed object until storage changes
let lastRaw: unknown = null;
let lastClean: Shortlist[] = NONE;
function cleanCached(raw: unknown): Shortlist[] {
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastClean = cleanLists(raw);
  }
  return lastClean;
}
