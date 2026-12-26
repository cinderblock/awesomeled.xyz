/**
 * The filter panel's finder: which fields a typed word leads to. People look
 * for the thing they want ("Ethernet"), not the column it is filed under
 * ("Interfaces"), so a field is found by its name or by the values it can be
 * filtered on. Spelling variants count as the same, as in the site's search.
 */

import { matchesTerm, queryTerms, searchable, type SearchableText } from './search-text';
import { countFacet, type ModelColumn } from './table-model';
import type { BaseEntry } from './types';

export interface FindableColumn extends ModelColumn {
  label: string;
  sectionLabel: string;
}

export interface FieldMatch {
  /** The field itself is called that, not just one of its values */
  byName: boolean;
  /** Its values that match, most common first */
  values: string[];
}

// One letter is in nearly every field's values
const MIN_VALUE_QUERY = 2;

/** Prepare a category's fields once, then ask what each query matches. */
export function fieldFinder(
  columns: readonly FindableColumn[],
  rows: BaseEntry[]
): (query: string) => Map<string, FieldMatch> {
  const prepared = columns.map((column) => ({
    key: column.key,
    name: searchable(`${column.label} ${column.sectionLabel} ${column.key}`),
    values:
      column.filterKind === 'select'
        ? countFacet(column, rows).map(({ value }) => ({ value, text: searchable(value) }))
        : [],
  }));
  return (query) => {
    const terms = queryTerms(query);
    const matches = (text: SearchableText) => terms.every((term) => matchesTerm(text, term));
    const byValue = query.trim().length >= MIN_VALUE_QUERY;
    const found = new Map<string, FieldMatch>();
    for (const { key, name, values } of prepared) {
      const match: FieldMatch = {
        byName: matches(name),
        values: byValue ? values.filter(({ text }) => matches(text)).map(({ value }) => value) : [],
      };
      if (match.byName || match.values.length > 0) found.set(key, match);
    }
    return found;
  };
}
