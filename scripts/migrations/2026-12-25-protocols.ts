#!/usr/bin/env bun
/**
 * Pixels and pixel ICs point at their protocol (plans/pixel-protocols.md).
 *
 * - data.type, a free-text family label ("WS2811/12", "4chWS2811/12"), becomes
 *   data.protocol: the id of a file in database/protocols, or a list for a part
 *   with a speed pin, the default first.
 * - data.protocol_basis says whether the part's own datasheet describes the
 *   protocol (`datasheet`) or only a maker's or controller maker's statement,
 *   or a measurement, does (`claim`).
 * - data.protocol_notes holds what sets a part apart within its protocol.
 * - sources['data.type'] moves to sources['data.protocol'], replaced where the
 *   old one argued for a different label.
 *
 * Every pixel and pixel IC is in ASSIGNMENTS or NO_PROTOCOL; an entry in
 * neither stops the run. Assign it from a datasheet or a maker's source, never
 * from the look of its name.
 */

import { getJS, has, migrateCategory, orderKeys, remove, setJS } from './lib';
import { ASSIGNMENTS, NO_PROTOCOL, NOTE_EDITS, type Source } from './2026-12-25-protocols.data';

const list = (v: unknown): Source[] =>
  v == null ? [] : ((Array.isArray(v) ? v : [v]) as Source[]);

function editNotes(ref: string, sources: Source[]): Source[] {
  const out = sources.map((s) => ({ ...s }));
  for (const [from, to] of NOTE_EDITS[ref] ?? []) {
    const hit = out.find((s) => s.notes?.includes(from));
    if (!hit) throw new Error(`${ref}: no source note contains "${from}"`);
    hit.notes = hit.notes!.replace(from, to).trim();
  }
  return out;
}

const seen = new Set<string>();
let changed = 0;
for (const category of ['pixels', 'pixel-ics']) {
  changed += migrateCategory(category, (doc, { id }) => {
    const ref = `${category}/${id}`;
    const to = ASSIGNMENTS[ref];
    seen.add(ref);
    if (!to) {
      if (!NO_PROTOCOL.has(ref)) throw new Error(`${ref}: in neither ASSIGNMENTS nor NO_PROTOCOL`);
      if (has(doc, ['data', 'type'])) throw new Error(`${ref}: NO_PROTOCOL, but has a data.type`);
      return false;
    }
    if (has(doc, ['data', 'protocol'])) return false; // already migrated

    let sources: Source[];
    if (typeof to.source === 'string') sources = list(getJS(doc, ['sources', to.source]));
    else if (to.source) sources = [to.source];
    else sources = editNotes(ref, list(getJS(doc, ['sources', 'data.type'])));
    if (sources.length === 0) throw new Error(`${ref}: no source for its protocol`);

    setJS(doc, ['data', 'protocol'], to.protocol);
    setJS(doc, ['data', 'protocol_basis'], to.basis);
    if (to.notes) setJS(doc, ['data', 'protocol_notes'], to.notes);
    remove(doc, ['data', 'type']);
    orderKeys(doc, ['data'], ['protocol', 'protocol_basis', 'protocol_notes']);
    remove(doc, ['sources', 'data.type']);
    setJS(doc, ['sources', 'data.protocol'], sources.length === 1 ? sources[0] : sources);
    return true;
  }).length;
}
for (const ref of [...Object.keys(ASSIGNMENTS), ...NO_PROTOCOL])
  if (!seen.has(ref)) throw new Error(`${ref}: no such entry`);
console.log(`${changed} entries migrated`);
