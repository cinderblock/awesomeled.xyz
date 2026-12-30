/**
 * The few facts that tell one entry from its neighbors: the first default
 * table columns it has a value for. Search results, page descriptions and
 * link-preview cards all show the same ones.
 */

import { buildTableColumns, type TableColumn } from '~/components/data/table-columns';
import { factWording, spacedUnits } from './fact-wording';
import { loadFieldCatalog } from './fields.server';
import type { BaseEntry } from './types';

// Columns that are shown elsewhere next to the facts, or say nothing about the entry
const NOT_KEY_FACTS = new Set([
  'links',
  'name',
  'creator',
  'status',
  'updated',
  // Worked out from several examples: they mean little without their notes
  'pricing',
  'pricing.examples',
  // The price already says free, or per month
  'payment',
]);
const KEY_FACT_MAX_LENGTH = 36;

// Like the catalog itself: cached for a production build (prerendering asks
// hundreds of times per category), rebuilt on every call in dev
const factColumnCache = new Map<string, TableColumn[]>();

/** The default columns of a category that can serve as key facts, in order. */
export function factColumns(categoryId: string): TableColumn[] {
  if (process.env.NODE_ENV === 'production') {
    const cached = factColumnCache.get(categoryId);
    if (cached) return cached;
  }
  const columns = buildTableColumns(categoryId, loadFieldCatalog(categoryId)).filter(
    (c) => c.isDefault && !NOT_KEY_FACTS.has(c.key)
  );
  if (process.env.NODE_ENV === 'production') factColumnCache.set(categoryId, columns);
  return columns;
}

/**
 * Up to `max` short facts about an entry, each readable on its own
 * ("16 outputs", "sACN, Art-Net", "$219").
 */
export function keyFacts(
  categoryId: string,
  entry: BaseEntry,
  columns: TableColumn[],
  max = 3
): string[] {
  const facts: string[] = [];
  for (const col of columns) {
    if (facts.length >= max) break;
    const text = col.text(entry);
    // "No", "None" and zero counts are not what tells two entries apart
    if (!text || text.length > KEY_FACT_MAX_LENGTH || ['No', 'None', '0'].includes(text)) continue;
    const wording = factWording(categoryId, col.key);
    if (!wording) throw new Error(`Say how ${categoryId} ${col.key} reads in lib/fact-wording.ts`);
    facts.push(wording(col.field?.kind === 'quantity' ? spacedUnits(text) : text));
  }
  return facts;
}

// About what fits on one line of a card on a phone
const CARD_LINE = 42;

/** As many key facts as fit on a short card, which shows the price by itself. */
export function cardFacts(categoryId: string, entry: BaseEntry): string {
  const columns = factColumns(categoryId).filter((c) => c.key !== 'price');
  let line = '';
  for (const fact of keyFacts(categoryId, entry, columns, 4)) {
    const longer = line ? `${line} · ${fact}` : fact;
    if (line && longer.length > CARD_LINE) break;
    line = longer;
  }
  return line;
}
