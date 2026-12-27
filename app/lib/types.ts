export interface CategoryColor {
  hue: number; // OKLCH hue value (0-360)
  name: string; // Human-readable color name
}

export interface Category {
  id: string;
  name: string;
  description: string;
  path: string;
  viewType: 'table' | 'tile' | 'both';
  color: CategoryColor;
}

// Rainbow colors in wheel order (the tabs read as a rainbow). The original
// twelve sit about 30° apart; the three power categories share the wide gap
// that was left between lime and green.
export const CATEGORIES: Category[] = [
  {
    id: 'controllers',
    name: 'Controllers',
    description: 'Devices that generate pixel data signals',
    path: '/controllers',
    viewType: 'table',
    color: { hue: 0, name: 'red' },
  },
  {
    id: 'pixels',
    name: 'Pixels',
    description: 'Addressable LEDs with integrated ICs',
    path: '/pixels',
    viewType: 'both',
    color: { hue: 30, name: 'orange' },
  },
  {
    id: 'pixel-ics',
    name: 'Pixel ICs',
    description: 'Standalone LED driver chips',
    path: '/pixel-ics',
    viewType: 'table',
    color: { hue: 55, name: 'gold' },
  },
  {
    id: 'pattern-drivers',
    name: 'Pattern Drivers',
    description: 'Software for creating and sending LED patterns',
    path: '/pattern-drivers',
    viewType: 'table',
    color: { hue: 85, name: 'lime' },
  },
  {
    id: 'power-supplies',
    name: 'Power Supplies',
    description: 'Mains to low-voltage DC supplies for pixel power',
    path: '/power-supplies',
    viewType: 'table',
    color: { hue: 100, name: 'chartreuse' },
  },
  {
    id: 'fuses',
    name: 'Fuses',
    description: 'Fuses, fuse holders, and fuse blocks for power feeds',
    path: '/fuses',
    viewType: 'table',
    color: { hue: 115, name: 'leaf' },
  },
  {
    id: 'wire',
    name: 'Wire',
    description: 'Wire and cable for power feeds, by gauge',
    path: '/wire',
    viewType: 'table',
    color: { hue: 130, name: 'emerald' },
  },
  {
    id: 'connectors',
    name: 'Connectors',
    description: 'Common connectors used in LED products',
    path: '/connectors',
    viewType: 'both',
    color: { hue: 145, name: 'green' },
  },
  {
    id: 'microboards',
    name: 'DIY MicroBoards',
    description: 'Microcontroller boards for driving pixels',
    path: '/microboards',
    viewType: 'table',
    color: { hue: 175, name: 'teal' },
  },
  {
    id: 'level-converters',
    name: 'Level Converters',
    description: 'Devices that translate signal levels',
    path: '/level-converters',
    viewType: 'table',
    color: { hue: 200, name: 'cyan' },
  },
  {
    id: 'adapters',
    name: 'Adapters',
    description: 'Hardware adapters for pixel systems',
    path: '/adapters',
    viewType: 'table',
    color: { hue: 230, name: 'blue' },
  },
  {
    id: 'drive-libraries',
    name: 'Drive Libraries',
    description: 'Software libraries for driving pixels',
    path: '/drive-libraries',
    viewType: 'table',
    color: { hue: 265, name: 'indigo' },
  },
  {
    id: 'pixel-decoders',
    name: 'Pixel Decoders',
    description: 'Devices that decode pixel protocols',
    path: '/pixel-decoders',
    viewType: 'table',
    color: { hue: 295, name: 'purple' },
  },
  {
    id: 'diffusive-materials',
    name: 'Diffusive Materials',
    description: 'Materials for diffusing LED light',
    path: '/diffusive-materials',
    viewType: 'both',
    color: { hue: 325, name: 'magenta' },
  },
  {
    id: 'commercial-systems',
    name: 'Commercial Systems',
    description: 'Complete commercial pixel systems',
    path: '/commercial-systems',
    viewType: 'table',
    color: { hue: 350, name: 'rose' },
  },
];

// One item of an entry's `related` array (schema: common.json#/definitions/related).
// `ref` is an internal "<category>/<slug>" reference; entries without one are
// external products identified by `name` (+ optional `url`). Family types
// (replacement…related) and compatibility types (uses, host, compatible) —
// see EDGE_KINDS in relations.ts for how each renders.
export interface RelatedItem {
  type:
    | 'replacement'
    | 'predecessor'
    | 'variant'
    | 'accessory'
    | 'related'
    | 'uses'
    | 'host'
    | 'compatible';
  ref?: string;
  name?: string;
  url?: string;
  notes?: string;
  /** Where the relationship was verified (common.json#/definitions/source) */
  source?: SourceRecord;
}

// One provenance record (common.json#/definitions/source)
export interface SourceRecord {
  url: string;
  /** YYYY-MM-DD (or YYYY-MM) the source was read */
  retrieved?: string;
  notes?: string;
}

// One value measured on real parts (common.json#/definitions/measurement)
export interface Measurement {
  /** Written like the field it measures ("10mA") */
  value: unknown;
  conditions?: string;
  by?: string;
  /** YYYY-MM-DD, YYYY-MM or YYYY */
  date?: string;
  url?: string;
  notes?: string;
}

/** An entry's measurements of one field (`measurements[path]`), or [] */
export function measurementsOf(entry: unknown, path: string): Measurement[] {
  const all = (entry as { measurements?: unknown } | null | undefined)?.measurements;
  if (!all || typeof all !== 'object') return [];
  const list = (all as Record<string, unknown>)[path];
  return Array.isArray(list) ? (list as Measurement[]) : [];
}

// Why one value is in doubt, and the test that would settle it
// (common.json#/definitions/unconfirmed)
export interface Unconfirmed {
  reason: string;
  test: string;
}

/** An entry's values that only a test can settle, by dotted field path */
export function unconfirmedOf(entry: unknown): Record<string, Unconfirmed> {
  const all = (entry as { unconfirmed?: unknown } | null | undefined)?.unconfirmed;
  return all && typeof all === 'object' ? (all as Record<string, Unconfirmed>) : {};
}

// An entry of any category: its YAML fields, typed by the category schema
// (database/_schema) and read through the field catalog (app/lib/fields.ts)
export interface BaseEntry {
  id: string;
  name: string;
  updated: Date;
  related?: RelatedItem[] | null;
  [key: string]: unknown;
}
