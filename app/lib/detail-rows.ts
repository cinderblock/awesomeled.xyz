/**
 * How an entry's fields become the rows of its cards: notes move under the
 * value they explain, a pair of limits becomes one range, and a group whose
 * parts already say what they belong to ("Max pixels per output") hands them
 * up instead of nesting them.
 *
 * Pure: EntryDetails.tsx draws the rows.
 */

import { fixedFieldLabel, isPlainObject, type FieldMeta } from './fields';

/** What the field catalog knows about a field, for the entry's own fields only */
export type FieldInfo = Pick<FieldMeta, 'kind' | 'quantity' | 'description'>;

export interface DetailRow {
  key: string;
  /** Dotted path from the entry's root */
  path: string;
  value: unknown;
  /** The field's `<key>_notes` */
  note?: string;
}

const NOTES = '_notes';

export function detailRows(entries: [string, unknown][], prefix?: string): DetailRow[] {
  const all = new Map(entries);
  const rows: DetailRow[] = [];
  for (const [key, value] of entries) {
    if (value == null) continue;
    // Shown with the field it is about
    if (key.endsWith(NOTES) && all.get(key.slice(0, -NOTES.length)) != null) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const note = all.get(key + NOTES);
    if (note == null && isPlainObject(value)) {
      const parts = Object.entries(value).filter(([, v]) => v != null);
      const named = ([part]: [string, unknown]) =>
        part.endsWith(NOTES) || fixedFieldLabel(`${path}.${part}`) != null;
      if (parts.length > 0 && parts.every(named)) {
        rows.push(...detailRows(parts, path));
        continue;
      }
    }
    rows.push({ key, path, value, ...(note == null ? {} : { note: String(note) }) });
  }
  return rows;
}

const RANGE_KEYS = new Set(['min', 'max', 'min_notes', 'max_notes', 'notes']);

export interface Range {
  min?: string | number;
  max?: string | number;
  notes: string[];
}

/** `{min, max}` with nothing else to it but notes, or null. */
export function asRange(value: unknown): Range | null {
  if (!isPlainObject(value) || !Object.keys(value).every((key) => RANGE_KEYS.has(key))) return null;
  const { min, max } = value;
  const limit = (v: unknown) => v == null || typeof v === 'number' || typeof v === 'string';
  if (!limit(min) || !limit(max) || (min == null && max == null)) return null;
  return {
    ...(min == null ? {} : { min: min as string | number }),
    ...(max == null ? {} : { max: max as string | number }),
    notes: [value.min_notes, value.max_notes, value.notes].filter((n) => n != null).map(String),
  };
}

/** Text too long to read in the narrow column beside a label */
export function isLong(value: unknown): boolean {
  if (typeof value === 'string') return value.length > 60 && !/^https?:/.test(value);
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && !/^https?:/.test(item)) &&
    value.some((item) => String(item).length > 30)
  );
}
