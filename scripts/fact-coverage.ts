#!/usr/bin/env bun
/**
 * How many entries fill in the facts someone choosing a part looks for.
 *
 *   bun run coverage:facts                      # per category (Markdown)
 *   bun run coverage:facts --missing pixels     # ...and which entries lack each fact
 *
 * Counts entries that are still sold: nobody chooses a discontinued part. A
 * recorded `false`, `0`, or empty list counts as filled in: a source was
 * checked and says "none". Images and datasheets of every entry, sold or not,
 * are in `bun run coverage:assets`.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { parse } from 'yaml';

/** The facts that decide a choice, by category: field paths, first one filled in counts */
const FACTS: Record<string, string[][]> = {
  controllers: [
    ['status'],
    ['release_year'],
    ['price'],
    ['images'],
    ['inputs.protocols'],
    ['outputs.count'],
    ['outputs.pixels.max_per_output', 'outputs.pixels.max_total'],
    ['outputs.protocols', 'software.firmware'],
    ['outputs.connector'],
    ['outputs.driver.buffered'],
    ['power.voltage'],
    ['software.works_with', 'software.firmware'],
  ],
  adapters: [
    ['status'],
    ['price'],
    ['images'],
    ['outputs.count'],
    ['outputs.connector'],
    ['outputs.driver.buffered'],
    ['related'],
  ],
  pixels: [
    ['status'],
    ['price'],
    ['images'],
    ['datasheet'],
    ['data.protocol'],
    ['color.order'],
    ['color.pwm_frequency'],
    ['electrical.led_voltage', 'electrical.supply_voltage'],
    ['electrical.channel_current', 'electrical.wattage'],
    ['electrical.quiescent_current'],
    ['electrical.gpio.min'],
    ['physical.packages'],
  ],
  'pixel-ics': [
    ['status'],
    ['price'],
    ['datasheet'],
    ['data.protocol'],
    ['color.pwm_frequency'],
    ['electrical.supply_voltage'],
    ['electrical.max_current', 'electrical.current_range'],
    ['electrical.output_voltage'],
    ['electrical.gpio.min'],
    ['physical.packages'],
  ],
  connectors: [['status'], ['price'], ['images'], ['datasheet']],
  microboards: [['status'], ['price'], ['images'], ['datasheet'], ['power.gpio_voltage']],
  'level-converters': [['status'], ['price'], ['images'], ['datasheet']],
  'pixel-decoders': [['status'], ['price'], ['images'], ['datasheet']],
  'power-supplies': [['status'], ['price'], ['images'], ['datasheet']],
  fuses: [['status'], ['price'], ['images'], ['datasheet']],
  wire: [['status'], ['price'], ['images'], ['datasheet']],
  'commercial-systems': [['status'], ['images'], ['pricing.tier'], ['pricing.examples']],
  'diffusive-materials': [['status'], ['price'], ['images']],
  'pattern-drivers': [['status'], ['price'], ['payment'], ['images'], ['platforms']],
  'drive-libraries': [['status'], ['supported_ics', 'protocols'], ['language']],
};

const GONE = new Set(['discontinued', 'end-of-life']);

type Entry = Record<string, unknown> & { id: string };

function load(category: string): Entry[] {
  const dir = join('database', category);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml') && !f.startsWith('_'))
    .sort()
    .map((f) => ({ ...parse(readFileSync(join(dir, f), 'utf-8')), id: f.slice(0, -5) }));
}

const read = (entry: Entry, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>((v, k) => (v == null ? undefined : (v as Record<string, unknown>)[k]), entry);

const filled = (entry: Entry, paths: string[]) => paths.some((p) => read(entry, p) != null);

const args = process.argv.slice(2);
const missing = args.indexOf('--missing');
const only = missing >= 0 ? args[missing + 1] : undefined;
if (missing >= 0 && (!only || !FACTS[only])) {
  console.error(`--missing needs a category: ${Object.keys(FACTS).join(', ')}`);
  process.exit(1);
}

console.log('| Category | Entries | Still sold | Facts filled in, of the entries still sold |');
console.log('| --- | ---: | ---: | --- |');
for (const [category, facts] of Object.entries(FACTS)) {
  const all = load(category);
  const sold = all.filter((e) => !GONE.has(String(e.status)));
  const cells = facts.map((paths) => {
    const n = sold.filter((e) => filled(e, paths)).length;
    return `${paths[0]} ${Math.round((100 * n) / sold.length)}%`;
  });
  console.log(`| ${category} | ${all.length} | ${sold.length} | ${cells.join(', ')} |`);
}

if (only) {
  const sold = load(only).filter((e) => !GONE.has(String(e.status)));
  for (const paths of FACTS[only]!) {
    const without = sold.filter((e) => !filled(e, paths)).map((e) => e.id);
    if (without.length)
      console.log(`\n${paths.join(' or ')} (${without.length}): ${without.join(', ')}`);
  }
}
