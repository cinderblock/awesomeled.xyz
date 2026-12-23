/**
 * Prices that named a product's other versions in `price_source.notes` become
 * a list of versions (`price_options` in common.json). The amounts are the
 * ones the notes already gave, read on the entry's `price_source.retrieved`
 * date: nothing was looked up again.
 *
 * Entries whose note prices a different product (other name, chip, or rating)
 * keep it as a note.
 *
 * Usage: bun scripts/migrations/2026-12-22-price-options.ts
 */

import { getJS, migrateCategory, remove, setJS } from './lib';

type Form = 'bare-board' | 'enclosed' | 'ready-to-run' | 'kit';

interface Version {
  name: string;
  price: number;
  form?: Form;
  includes?: string;
  sku?: string;
}

interface Change {
  /** The single price now in the entry; anything else stops the migration */
  was: number;
  currency?: string;
  versions: Version[];
  /** What is left of the note; null drops it */
  notes: string | null;
  /** The part number moved to the version it names */
  dropPart?: boolean;
}

const board = (name: string, price: number, sku?: string): Version => ({
  name,
  price,
  form: 'bare-board',
  ...(sku ? { sku } : {}),
});

const coated = (uncoated: number, conformal: number): Change => ({
  was: uncoated,
  versions: [
    { name: 'Uncoated', price: uncoated },
    { name: 'Conformal coated', price: conformal },
  ],
  notes: 'RRP, USD ex tax',
});

const CHANGES: Record<string, Change> = {
  'controllers/quinled-dig-quad': {
    was: 42.49,
    versions: [
      board('Board antenna', 42.49),
      board('External antenna', 44.49),
      board('Ethernet', 49.99),
    ],
    notes: 'Dig-Quad v4, pre-assembled; acrylic case +$4.50. DrZzs (US) $47.00',
  },
  'controllers/quinled-dig-uno': {
    was: 32.49,
    versions: [
      board('Board antenna', 32.49),
      board('External antenna', 34.99),
      board('Ethernet', 39.99),
    ],
    notes: 'Dig-Uno v4, pre-assembled. DrZzs (US) $39.00',
  },
  'controllers/quinled-dig-octa': {
    was: 70.48,
    versions: [
      board('With Power-5', 70.48),
      board('With Power-7', 72.48),
      board('With Power-5HV (48 V)', 77.48),
      board('With Power-7HC (100 A)', 82.48),
    ],
    notes:
      'Brainboard-32-8L v4 $37.49 (QLD-DOBBV4) plus one powerboard at ALLNET China: Power-5 $32.99 (QLD-DOP5), Power-7 $34.99, Power-5HV $39.99, Power-7HC $44.99. The QuinLED shop gives the same starting price ("A working Brainboard-plus-Powerboard pair starts from $70.48")',
  },
  'controllers/blink-tape-controller': {
    was: 17.99,
    versions: [
      { name: 'PCB, for soldering to a strip', price: 17.99, sku: '1011' },
      { name: 'With JST connector', price: 18.99 },
    ],
    notes: null,
    dropPart: true,
  },
  'controllers/mini-8-port-controller': {
    was: 43,
    versions: [
      board('12 V, with WT32-ETH01', 43),
      board('5 V, with WT32-ETH01', 42),
      board('12 V, PCB only', 33),
      board('5 V, PCB only', 32),
    ],
    notes: 'Tindie now calls it the "Basic Eight Port LED Controller" (old URL redirects).',
  },
  'controllers/reactivo-2': {
    was: 150,
    currency: 'EUR',
    versions: [
      { name: 'OEM', price: 150, includes: 'controller only, Art-Net-only license' },
      { name: 'Full kit', price: 230, form: 'kit' },
      { name: 'OEM with software', price: 400, includes: 'LED Strip Studio license' },
      {
        name: 'Full kit with software',
        price: 480,
        form: 'kit',
        includes: 'LED Strip Studio license',
      },
    ],
    notes: 'Excl. VAT. reactivo.lighting lists the kit at EUR 225',
  },
  'controllers/pixlite-a4-s-mk3': coated(649, 715),
  'controllers/pixlite-e4-s-mk3': coated(449, 499),
  'controllers/pixlite-e16-s-mk3': coated(1099, 1209),
  'controllers/k32a-b': {
    was: 150,
    versions: [board('Board only', 150, 'K32A-B-None-None'), board('With BeagleBone Black', 250)],
    notes:
      'last list prices, no SD card; the product page is reachable again but delisted from the shop and every variant is out of stock',
    dropPart: true,
  },
  'adapters/rasppi-isolated-dmx': {
    was: 29.95,
    currency: 'EUR',
    versions: [
      { name: '3-pin XLR', price: 29.95 },
      { name: '5-pin XLR', price: 39.9 },
    ],
    notes: "The page doesn't say whether VAT is included",
  },
  'microboards/raspberry-pi-4-model-b': {
    was: 35,
    versions: [
      { name: '1GB', price: 35 },
      { name: '2GB', price: 67.5 },
      { name: '3GB', price: 83.75 },
      { name: '4GB', price: 100 },
      { name: '8GB', price: 165 },
    ],
    notes:
      'List prices from the product brief (published October 2026), after the 2025-2026 memory-cost rises; product page "From $35"',
  },
  'microboards/ttgo-esp32-poe': {
    was: 16.01,
    versions: [
      { name: 'Board only', price: 16.01, sku: 'H438-01' },
      { name: 'With downloader board', price: 17.62, sku: 'H439' },
    ],
    notes: 'T-Internet-POE V2',
    dropPart: true,
  },
  'microboards/esp32-s3-eth': {
    was: 16.99,
    versions: [
      { name: 'Board only', price: 16.99, sku: '28972' },
      { name: 'With PoE module', price: 20.99, sku: '28771' },
    ],
    notes: 'Without pin headers',
    dropPart: true,
  },
  'microboards/feather-m0-wifi': {
    was: 34.95,
    versions: [
      { name: 'uFL antenna, loose headers', price: 34.95 },
      { name: 'PCB antenna', price: 39.95 },
      { name: 'PCB antenna, headers pre-soldered', price: 36.95 },
    ],
    notes: null,
  },
};

const done = new Set<string>();
const changed: string[] = [];

for (const category of ['controllers', 'adapters', 'microboards']) {
  const ids = migrateCategory(category, (doc, { id }) => {
    const ref = `${category}/${id}`;

    // Its three prices were already a list, of kits
    if (ref === 'controllers/brightly') {
      const kits = getJS(doc, ['price']) as Version[];
      if (kits.every((kit) => kit.form)) return false;
      setJS(
        doc,
        ['price'],
        kits.map((kit) => ({ ...kit, form: 'kit' }))
      );
      return true;
    }

    const change = CHANGES[ref];
    if (!change) return false;
    done.add(ref);
    const price = getJS(doc, ['price']);
    if (Array.isArray(price)) return false;

    const expected = change.currency
      ? { amount: change.was, currency: change.currency }
      : change.was;
    if (JSON.stringify(price) !== JSON.stringify(expected)) {
      throw new Error(`${ref}: expected price ${JSON.stringify(expected)}`);
    }
    setJS(
      doc,
      ['price'],
      change.versions.map((v) => ({
        ...v,
        price: change.currency ? { amount: v.price, currency: change.currency } : v.price,
      }))
    );
    if (change.notes) setJS(doc, ['price_source', 'notes'], change.notes);
    else remove(doc, ['price_source', 'notes']);
    if (change.dropPart) remove(doc, ['price_source', 'part']);
    return true;
  });
  changed.push(...ids.map((id) => `${category}/${id}`));
}

const missing = Object.keys(CHANGES).filter((ref) => !done.has(ref));
if (missing.length > 0) throw new Error(`No such entry: ${missing.join(', ')}`);
console.log(`${changed.length} entries changed`);
for (const ref of changed) console.log(`  ${ref}`);
