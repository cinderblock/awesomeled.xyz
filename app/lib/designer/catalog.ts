/**
 * Part catalog for the System Designer.
 *
 * Turns database entries into slim, client-safe options: only the fields the
 * designer reasons about, already parsed into numbers. Built once at
 * prerender time by the /designer loader; pure, so the unit tests feed it
 * synthetic entries.
 *
 * Cross-category facts (which pixels a controller lists, which firmware it
 * runs, which board it sits on) come from the relation graph
 * (app/lib/relations.ts) rather than being re-derived here, so the designer
 * improves automatically as cross-links are filled in.
 */

import type { BaseEntry } from '../types';
import { parseQuantity } from '../quantity';
import { formatPriceText, parsePrice, priceUSD, toUSD } from '../currency';
import { optionPrice, priceOptions, type PriceOption } from '../price-options';
import { flattenPlatforms } from '../platforms';
import { firstImageFile, imageUrl } from '../images';
import {
  namedProtocols,
  normalizeName,
  otherNames,
  type Database,
  type RelationGraph,
} from '../relations';

// ---------------------------------------------------------------------------
// Shared helpers

type Dict = Record<string, unknown>;

function dict(v: unknown): Dict {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Dict) : {};
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function strings(v: unknown): string[] {
  if (typeof v === 'string') return v.trim() ? [v.trim()] : [];
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim());
}

/** Small thumbnail of the entry's first image (built by scripts/thumbs.ts) */
function imagePath(category: string, entry: BaseEntry): string | undefined {
  const file = firstImageFile(entry);
  return file ? imageUrl(category, file, 'sm') : undefined;
}

/** The entry's other names, for the pickers' search; undefined when it has none */
function searchNames(entry: BaseEntry): string[] | undefined {
  const names = otherNames(entry);
  return names.length > 0 ? names : undefined;
}

/** Discontinued or end-of-life: still usable in a design, but flagged */
export function isRetired(status: string | undefined): boolean {
  return status === 'discontinued' || status === 'end-of-life';
}

/**
 * Nominal supply voltage for a database voltage value. Ranges ("3-7.5V")
 * resolve to 5 V when they include it — the rail such parts are run from —
 * and otherwise to their upper end.
 */
export function nominalVoltage(v: unknown): number | null {
  const q = parseQuantity(v, 'voltage');
  if (!q) return null;
  if (q.max == null) return q.value;
  return q.value <= 5 && q.max >= 5 ? 5 : q.max;
}

/** Loose voltage: schema-strict values, plus bare "12" / "5.5V" style strings */
function looseVoltage(v: unknown): number | null {
  const strict = nominalVoltage(v);
  if (strict != null) return strict;
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d+(?:\.\d+)?)\s*V?$/i);
  return m ? parseFloat(m[1]) : null;
}

/** Loose current: schema-strict values, plus "30A" / "1.5 A" style strings */
function looseCurrent(v: unknown): number | null {
  const strict = parseQuantity(v, 'current');
  if (strict) return strict.value;
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d+(?:\.\d+)?)\s*(mA|A)$/i);
  if (!m) return null;
  return parseFloat(m[1]) * (m[2].toLowerCase() === 'ma' ? 1e-3 : 1);
}

/** The current a piece of text names, when it names exactly one: "7.5 A fuse per port" -> 7.5 */
export function onlyAmps(text: string | undefined): number | null {
  const found = [...(text ?? '').matchAll(/(\d+(?:\.\d+)?)\s*A\b/g)].map((m) => parseFloat(m[1]));
  return new Set(found).size === 1 ? found[0] : null;
}

// ---------------------------------------------------------------------------
// Prices

export interface PriceTier {
  /** Quantity this unit price applies from */
  qty: number;
  /** Unit price in USD */
  usd: number;
  sku?: string;
}

export interface PriceInfo {
  /** Quantity-tier unit prices, ascending by quantity (one tier = flat price) */
  tiers: PriceTier[];
  /** Single-unit price as written, in its original currency ("€120", "$3–8") */
  text: string | null;
  /** ISO currency the price is published in; USD figures are converted from it */
  currency: string | null;
  /** High end of a published range ("$3–8"), per unit in USD; null for a single figure */
  maxUSD: number | null;
  /** Who published the price ("LCSC"), when recorded */
  vendor?: string;
  /** YYYY-MM-DD (or YYYY-MM) the price was read */
  retrieved?: string;
  /** Sold in versions: which one this prices, and what the others cost */
  versionNote?: string;
}

const NO_PRICE: PriceInfo = { tiers: [], text: null, currency: null, maxUSD: null };

/**
 * Price as quantity tiers in USD. Accepts a plain price (number, "$25",
 * {amount, currency}), a range ({amount, max}) or published quantity tiers ([{qty, price, sku}]). A product sold in versions
 * is priced at the cheapest, named in `versionNote`. `raw` is the price value
 * when it isn't the entry's own (one of its versions, say).
 */
export function buildPrice(entry: BaseEntry, raw: unknown = entry.price): PriceInfo {
  const source = dict(entry.price_source);
  const provenance = { vendor: str(source.vendor), retrieved: str(source.retrieved) };

  const options = priceOptions(raw);
  if (options) {
    const known = options
      .map((option) => ({ option, usd: priceUSD(option.price) }))
      .filter((o): o is { option: PriceOption; usd: number } => o.usd != null)
      .sort((a, b) => a.usd - b.usd)
      .map(({ option }) => option);
    if (known.length === 0) return { ...NO_PRICE, ...provenance };
    const [cheapest, ...others] = known;
    const named = (o: PriceOption) => `${o.name}${o.includes ? ` (${o.includes})` : ''}`;
    return {
      ...buildPrice(entry, cheapest.price),
      versionNote: [
        `Price is for ${named(cheapest)}`,
        ...others.map((o) => `${named(o)} is ${optionPrice(o)}`),
      ].join('; '),
    };
  }

  if (Array.isArray(raw)) {
    const tiers: PriceTier[] = [];
    let currency: string | null = null;
    for (const item of raw) {
      const t = dict(item);
      const qty = num(t.qty);
      const parsed = parsePrice(t.price);
      const usd = parsed ? toUSD(parsed) : null;
      if (qty == null || qty < 1 || !parsed || usd == null) continue;
      tiers.push({ qty, usd, sku: str(t.sku) });
      currency ??= parsed.currency;
    }
    if (tiers.length === 0) return { ...NO_PRICE, ...provenance };
    tiers.sort((a, b) => a.qty - b.qty);
    return {
      tiers,
      text: formatPriceText({ amount: tiers[0].usd, currency: 'USD' }),
      currency,
      maxUSD: null,
      ...provenance,
    };
  }

  const parsed = parsePrice(raw);
  const usd = parsed ? toUSD(parsed) : null;
  if (!parsed || usd == null) return { ...NO_PRICE, ...provenance };
  return {
    tiers: [{ qty: 1, usd }],
    text: formatPriceText(parsed),
    currency: parsed.currency,
    maxUSD: parsed.max != null ? toUSD({ amount: parsed.max, currency: parsed.currency }) : null,
    ...provenance,
  };
}

/** Unit price in USD when buying `qty`: the deepest tier that quantity reaches */
export function unitPriceAt(price: PriceInfo, qty: number): PriceTier | null {
  if (price.tiers.length === 0) return null;
  let best = price.tiers[0];
  for (const tier of price.tiers) if (tier.qty <= qty) best = tier;
  return best;
}

export interface Cost {
  /** The quantity tier the unit price comes from */
  tier: PriceTier;
  unitUSD: number;
  /** High end per unit when the price is a published range */
  unitMaxUSD: number | null;
  totalUSD: number;
  totalMaxUSD: number | null;
}

/** What `qty` of a part costs. A published range carries through to the total. */
export function costOf(price: PriceInfo, qty: number): Cost | null {
  const tier = unitPriceAt(price, qty);
  if (!tier) return null;
  // A range is a single-unit street price; quantity tiers are exact figures
  const max = price.maxUSD != null && price.maxUSD > tier.usd ? price.maxUSD : null;
  return {
    tier,
    unitUSD: tier.usd,
    unitMaxUSD: max,
    totalUSD: tier.usd * qty,
    totalMaxUSD: max != null ? max * qty : null,
  };
}

// ---------------------------------------------------------------------------
// Pixels (integrated pixels and bare driver ICs)

/** 20 mA per colour channel: the classic budget when no current is recorded */
export const TYPICAL_CHANNEL_AMPS = 0.02;
/** Integrated 12 V pixels run their channels leaner; median of the recorded ones */
export const TYPICAL_HV_CHANNEL_AMPS = 0.012;
/** Lowest rail that can string a pixel's red, green and blue dice in series (about 2 + 3 + 3 V, plus the driver) */
export const SERIES_MIN_VOLTS = 9;
/**
 * A maker's whole-pixel power, in units of one channel's (current × voltage),
 * that still means one shared current. Three parallel channels would be 3, so
 * the top is halfway there. Makers round up: SK6813 HV's 0.2 W is 1.9 times.
 */
export const SERIES_POWER_RATIO = [0.5, 2] as const;

/** Rails a wide-range pixel is offered on */
const PIXEL_VOLTAGES = [3.3, 5, 12, 24, 48];
/** String voltages offered for driver ICs, which run whatever the LEDs need */
const IC_VOLTAGES = [5, 12, 24];

export interface PixelOption {
  /** Entry slug, or `ic-<slug>` for a bare driver IC from /pixel-ics */
  id: string;
  kind: 'pixel' | 'ic';
  /** Entry page */
  path: string;
  /** `<category>/<slug>`, the relation-graph key */
  ref: string;
  name: string;
  /** Other names it goes by, as recorded; search finds it by them */
  aliases?: string[];
  image?: string;
  status?: string;
  /** The protocols it takes (data.protocol), its default first */
  protocols: { id: string; name: string }[];
  /** true = clocked (data + clock), false = data-only, null = unknown */
  clocked: boolean | null;
  /** Has a failover data wire (WS2813-style) */
  backupLine: boolean;
  /** Colour channels per pixel (3 = RGB, 4 = RGBW) */
  channels: number;
  /**
   * Pixels one part drives: 1, except driver ICs with enough outputs for
   * several pixels (a 9-channel chip runs three RGB pixels)
   */
  pixelsPerPart: number;
  colorOrder?: string;
  /** Bits per colour channel (8, 16 …), when recorded */
  channelBits: number | null;
  bitrateHz: number | null;
  /** Bits per pixel on the data line */
  bitsPerPixel: number | null;
  /** Hardware limit on string length, when the datasheet/testing gives one */
  maxPerString: number | null;
  maxPerStringNotes?: string;
  /** Nominal LED rail voltage (null = not recorded; treated as 5 V) */
  voltage: number | null;
  /** Rail voltages to choose between; one entry = fixed */
  voltageChoices: number[];
  /** Logic supply the data input is referenced to */
  logicVoltage: number | null;
  /** Lowest data voltage read as a logic high (gpio.min) */
  logicHighMin: number | null;
  /** Highest voltage the data pin tolerates (gpio.max) */
  logicMax: number | null;
  /** One colour channel fully on, in amps */
  channelAmps: number;
  ampsBasis: 'datasheet' | 'pixel wattage' | 'typical';
  /**
   * The colour dice are wired in series and share one current (12 V parts
   * such as WS2815): full white draws channelAmps once, not once per channel
   */
  series: boolean;
  /** Datasheet channel limit when the typical figure was used instead */
  channelAmpsLimit?: number;
  /** Idle draw per pixel in amps */
  quiescentAmps: number | null;
  packages?: string;
  price: PriceInfo;
}

/**
 * Colour channels per pixel. Pixels record no channel count, so it comes from
 * the channel order ("GRBW" -> 4); driver ICs record data.channels directly.
 */
export function pixelChannels(entry: BaseEntry): number {
  const data = dict(entry.data);
  const explicit = num(data.channels);
  if (explicit != null && explicit > 0) return explicit;
  const order = str(dict(entry.color).order);
  if (order) {
    const letters = order.replace(/[^A-Za-z]/g, '').length;
    if (letters >= 3 && letters <= 6) return letters;
  }
  return /rgbw/i.test(entry.name) ? 4 : 3;
}

/** Leading integer of a bit-depth value: 8, "8+5" -> 8, "16+5" -> 16 */
function leadingBits(v: unknown): number | null {
  if (typeof v === 'number') return v > 0 ? v : null;
  // Selectable depths (common.json channel_bits): the smallest, which any
  // controller can send
  if (Array.isArray(v)) {
    const bits = v.filter((b): b is number => typeof b === 'number' && b > 0);
    return bits.length ? Math.min(...bits) : null;
  }
  if (typeof v !== 'string') return null;
  const m = v.match(/^\s*(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

function wholeNumber(v: unknown): number | null {
  if (typeof v === 'number') return v > 0 ? Math.floor(v) : null;
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return parseInt(v.trim(), 10);
  return null;
}

function sharedPixelFields(entry: BaseEntry) {
  const data = dict(entry.data);
  const physical = dict(entry.physical);
  const packages = strings(physical.packages);
  return {
    name: entry.name,
    aliases: searchNames(entry),
    status: str(entry.status),
    protocols: [],
    clocked: typeof data.clocked === 'boolean' ? data.clocked : null,
    backupLine: data.backup_line === true,
    channels: pixelChannels(entry),
    bitrateHz: parseQuantity(data.bitrate, 'frequency')?.value ?? null,
    bitsPerPixel: num(data.pixel_size_bits),
    maxPerString: wholeNumber(data.max_per_string),
    maxPerStringNotes: str(data.max_per_string_notes),
    packages: packages.length ? packages.join(', ') : undefined,
    price: buildPrice(entry),
  };
}

/** An integrated pixel (LED + driver in one package) from /pixels */
export function buildPixelOption(entry: BaseEntry): PixelOption {
  const el = dict(entry.electrical);
  const color = dict(entry.color);
  const gpio = dict(el.gpio);
  const shared = sharedPixelFields(entry);

  const ledRange = parseQuantity(el.led_voltage, 'voltage');
  // A wide-range part ("3-7.5V") may be run from any common rail inside it. One
  // without 5 V in its range ("24-48V") starts on the lowest: some of what the
  // entry covers may take no more.
  const choices =
    ledRange?.max != null
      ? PIXEL_VOLTAGES.filter((v) => v >= ledRange.value && v <= ledRange.max!)
      : [];
  const nominal = nominalVoltage(el.led_voltage ?? el.supply_voltage);
  const voltage =
    choices.length > 1 && nominal != null && !choices.includes(5) ? choices[0] : nominal;
  const logicVoltage =
    nominalVoltage(el.supply_voltage) ?? (voltage != null && voltage <= 5.5 ? voltage : null);

  // Full-white draw = one channel's current × channels × LED voltage. Without
  // a channel current, the maker's whole-pixel power (electrical.wattage)
  // stands in, shared evenly by the channels.
  const volts = voltage ?? 5;
  const current = parseQuantity(el.channel_current, 'current');
  const wattage = parseQuantity(el.wattage, 'power');
  let channelAmps = volts > 6 ? TYPICAL_HV_CHANNEL_AMPS : TYPICAL_CHANNEL_AMPS;
  let ampsBasis: PixelOption['ampsBasis'] = 'typical';
  if (current) {
    channelAmps = current.value;
    ampsBasis = 'datasheet';
  } else if (wattage) {
    channelAmps = wattage.value / volts / shared.channels;
    ampsBasis = 'pixel wattage';
  }

  // Dice in series pass one current, so the maker's whole-pixel power is what
  // a single channel draws at the LED voltage; parallel channels would make it
  // three times that. It takes both facts on record, and a rail high enough
  // to string the dice.
  const oneChannelWatts = current ? current.value * volts : 0;
  const series =
    current != null &&
    wattage != null &&
    volts >= SERIES_MIN_VOLTS &&
    wattage.value >= oneChannelWatts * SERIES_POWER_RATIO[0] &&
    wattage.value <= oneChannelWatts * SERIES_POWER_RATIO[1];
  // The two figures rarely agree to the milliwatt: size for the larger
  if (series && wattage) channelAmps = Math.max(channelAmps, wattage.value / volts);

  return {
    ...shared,
    id: String(entry.id),
    kind: 'pixel',
    pixelsPerPart: 1,
    path: `/pixels/${entry.id}`,
    ref: `pixels/${entry.id}`,
    image: imagePath('pixels', entry),
    colorOrder: str(color.order),
    channelBits: leadingBits(color.channel_bits),
    voltage,
    voltageChoices: choices.length > 1 ? choices : voltage != null ? [voltage] : [],
    logicVoltage,
    logicHighMin: nominalVoltage(gpio.min),
    logicMax: nominalVoltage(gpio.max),
    channelAmps,
    ampsBasis,
    series,
    quiescentAmps: parseQuantity(el.quiescent_current, 'current')?.value ?? null,
  };
}

/**
 * A bare driver IC from /pixel-ics, as used in strings, strips and modules
 * ("WS2811 12 V bullet nodes"). The LED voltage is the builder's choice, so
 * the option offers the common rails the IC's output stage can take.
 */
export function buildPixelIcOption(entry: BaseEntry): PixelOption {
  const el = dict(entry.electrical);
  const color = dict(entry.color);
  const gpio = dict(el.gpio);
  const shared = sharedPixelFields(entry);

  const outputMax = parseQuantity(el.output_voltage, 'voltage');
  const outputLimit = outputMax ? (outputMax.max ?? outputMax.value) : null;
  const supply = nominalVoltage(el.supply_voltage);
  const choices = outputLimit != null ? IC_VOLTAGES.filter((v) => v <= outputLimit) : IC_VOLTAGES;
  const voltageChoices = choices.length ? choices : [5];
  // 12 V is the usual string voltage for IC-based pixels. With no output
  // rating recorded, an IC whose only known supply is 5 V is assumed to be a
  // 5 V part.
  const prefers5 = outputLimit == null && supply != null && supply <= 5.5;
  const voltage = !prefers5 && voltageChoices.includes(12) ? 12 : voltageChoices[0];

  // A chip with 6+ outputs drives several pixels: 9 channels are three RGB
  // pixels, 16 are four RGBW ones. The designer counts pixels, so the option
  // describes one pixel and remembers how many a chip covers.
  const outputs = shared.channels;
  const channels =
    outputs > 5 ? (outputs % 3 === 0 ? 3 : outputs % 4 === 0 ? 4 : outputs) : outputs;

  // max_current is what the output stage can sink, not what the LEDs are run
  // at: a 45 mA driver still feeds ordinary 20 mA LEDs.
  const limit = parseQuantity(el.max_current, 'current')?.value ?? null;
  const usesLimit = limit != null && limit <= TYPICAL_CHANNEL_AMPS;
  const idle = parseQuantity(el.quiescent_current, 'current')?.value ?? null;

  return {
    ...shared,
    id: `ic-${entry.id}`,
    kind: 'ic',
    channels,
    pixelsPerPart: outputs / channels,
    path: `/pixel-ics/${entry.id}`,
    ref: `pixel-ics/${entry.id}`,
    image: imagePath('pixel-ics', entry),
    colorOrder: undefined,
    channelBits: leadingBits(color.channel_bits),
    voltage,
    voltageChoices,
    logicVoltage: supply ?? 5,
    logicHighMin: nominalVoltage(gpio.min),
    logicMax: nominalVoltage(gpio.max),
    channelAmps: usesLimit ? limit : TYPICAL_CHANNEL_AMPS,
    ampsBasis: usesLimit ? 'datasheet' : 'typical',
    // How a bare chip's LEDs are wired is the builder's doing: assume the
    // arrangement that draws more
    series: false,
    channelAmpsLimit: !usesLimit && limit != null ? limit : undefined,
    // Recorded for the chip, and counted here per pixel
    quiescentAmps: idle != null ? (idle * channels) / outputs : null,
  };
}

// ---------------------------------------------------------------------------
// Controllers (and bare dev boards used as controllers)

/** Control-protocol names -> canonical tokens, shared by controllers and software */
const PROTOCOL_TOKENS: Record<string, string> = {
  'art-net': 'artnet',
  artnet: 'artnet',
  sacn: 'sacn',
  'e1.31': 'sacn',
  e131: 'sacn',
  ddp: 'ddp',
  kinet: 'kinet',
  dmx: 'dmx',
  dmx512: 'dmx',
  opc: 'opc',
};

export const PROTOCOL_LABELS: Record<string, string> = {
  artnet: 'Art-Net',
  sacn: 'sACN',
  ddp: 'DDP',
  kinet: 'KiNET',
  dmx: 'DMX',
  opc: 'OPC',
};

export function protocolToken(name: string): string | null {
  const key = name
    .trim()
    .toLowerCase()
    .replace(/\s*\(.*\)$/, '');
  return PROTOCOL_TOKENS[key] ?? null;
}

export interface LicenseTier {
  name: string;
  usd: number;
  text: string;
  /** Pixel count the tier is licensed for, when it is the tier's limit */
  pixels: number | null;
}

export interface OutputConnector {
  /** Connector entry slug when the controller references one */
  id?: string;
  /** Display text: the connector's name, or the free-text description */
  label: string;
  notes?: string;
}

export interface ControllerOption {
  /**
   * Entry slug; `mb-<slug>` for a bare dev board from /microboards;
   * `ad-<slug>` for a shield, cape or HAT from /adapters
   */
  id: string;
  kind: 'controller' | 'board' | 'adapter';
  path: string;
  ref: string;
  name: string;
  /** Other names it goes by, as recorded; search finds it by them */
  aliases?: string[];
  image?: string;
  status?: string;
  /** Pixel data outputs per unit; 0 when the entry records only auxiliary outputs (DMX ports) */
  outputs: number | null;
  maxPerOutput: number | null;
  /** Device-wide pixel limit (quoted for 8-bit RGB): the maker's, or what a board's memory holds */
  maxTotal: number | null;
  clockedSupport: 'clocked' | 'async' | 'both' | 'unknown';
  /** outputs.protocols exactly as the vendor lists them */
  listedProtocols: string[];
  /** Pixel option ids those names resolve to (via names, aliases, variants) */
  drives: string[];
  /** Ids of the protocols those names stand for (relations.ts namedProtocols) */
  driveProtocols: string[];
  /**
   * Normalized control-protocol tokens it accepts (artnet, sacn, …). Empty:
   * checked, it accepts none. Null: not recorded, so it may accept any.
   */
  inputProtocols: string[] | null;
  /** Pattern-source ids its maker says work with it (software.works_with) */
  worksWithIds: string[];
  /** Physical inputs for display ("Ethernet", "Wi-Fi") */
  inputs: string[];
  /** Can play patterns without a live source */
  standalone: boolean;
  differential: boolean;
  /** outputs.driver.buffered: false = data straight from CPU pins */
  buffered: boolean | null;
  /** Recorded logic level of the data pins (dev boards) */
  dataVoltage: number | null;
  /** Supply range the unit accepts; with a built-in supply, the pixel rail it gives */
  voltageMin: number | null;
  voltageMax: number | null;
  /** Plugs into mains (power.ac): its built-in supply sets the pixel rail */
  builtInSupply: boolean;
  /** Total current the board can pass to its outputs */
  boardAmps: number | null;
  /** Current limit per output */
  outputAmps: number | null;
  /** The fuse on each output, as recorded ("7.5 A fuse per port") */
  outputFuse?: string;
  /** Its rating, when that text gives exactly one; null otherwise */
  outputFuseAmps: number | null;
  outputConnector: OutputConnector | null;
  /** Host it has to sit on, as written (inputs.requires_host) */
  requiresHost?: string;
  /** Dev-board option ids the host resolves to */
  hostIds: string[];
  /** Name of the one host board a design has settled on (set by withHost, never in the catalog) */
  hostName?: string;
  /** Controller-side refresh limit */
  fpsMax: number | null;
  /** Firmware it ships with or runs, as written */
  firmware: string[];
  /** Pattern-source ids that firmware resolves to */
  firmwareIds: string[];
  /** IP rating / waterproof flag of the enclosure, when recorded */
  waterproof: string | boolean | null;
  /** Dev boards: lower-case tokens software platforms are matched against */
  platformTokens: string[];
  price: PriceInfo;
  /** Price tiers sold by license size ("4096 pixels") rather than by quantity */
  licenseTiers: LicenseTier[];
}

function buildLicenseTiers(raw: unknown): LicenseTier[] {
  // Versions that say nothing about pixels (a bare board, a kit) aren't licenses
  if (!Array.isArray(raw) || raw.every((item) => num(dict(item).pixels) == null)) return [];
  const tiers: LicenseTier[] = [];
  for (const item of raw) {
    const t = dict(item);
    const name = str(t.name);
    const parsed = parsePrice(t.price);
    const usd = parsed ? toUSD(parsed) : null;
    if (!name || !parsed || usd == null) continue;
    tiers.push({ name, usd, text: formatPriceText(parsed), pixels: num(t.pixels) });
  }
  return tiers.sort((a, b) => a.usd - b.usd);
}

function outgoingIds(
  graph: RelationGraph | undefined,
  ref: string,
  kind: string,
  categories: Record<string, (slug: string) => string>
): string[] {
  const ids: string[] = [];
  for (const edge of graph?.outgoing.get(ref) ?? []) {
    if (edge.kind !== kind) continue;
    const [category, slug] = edge.to.split('/');
    const toId = categories[category];
    if (toId && slug) ids.push(toId(slug));
  }
  return [...new Set(ids)];
}

const PIXEL_ID: Record<string, (slug: string) => string> = {
  pixels: (slug) => slug,
  'pixel-ics': (slug) => `ic-${slug}`,
};
const BOARD_ID: Record<string, (slug: string) => string> = { microboards: (slug) => `mb-${slug}` };
const SOURCE_ID: Record<string, (slug: string) => string> = { 'pattern-drivers': (slug) => slug };

export function buildControllerOption(
  entry: BaseEntry,
  graph?: RelationGraph,
  /** Adapters share the controllers' outputs / power shapes */
  category: 'controllers' | 'adapters' = 'controllers'
): ControllerOption {
  const outputs = dict(entry.outputs);
  const pixels = dict(outputs.pixels);
  const driver = dict(outputs.driver);
  const inputs = dict(entry.inputs);
  const power = dict(entry.power);
  const data = dict(entry.data);
  const software = dict(entry.software);
  const ref = `${category}/${entry.id}`;

  // An outputs block that lists nothing but auxiliary outputs (DMX ports,
  // relays) is the record of a device with no pixel outputs
  const outputKeys = Object.keys(outputs);
  const auxiliaryOnly = outputKeys.length > 0 && outputKeys.every((key) => key === 'auxiliary');

  const rawClocked = outputs.clocked;
  let clockedSupport: ControllerOption['clockedSupport'] = 'unknown';
  if (rawClocked === false || rawClocked === 'never') clockedSupport = 'async';
  else if (rawClocked === true || rawClocked === 'always') clockedSupport = 'clocked';
  else if (rawClocked === 'selectable' || rawClocked === 'both') clockedSupport = 'both';

  const inputTokens = [
    ...new Set(
      strings(inputs.protocols)
        .map(protocolToken)
        .filter((t): t is string => t != null)
    ),
  ];
  // `protocols: []` says none; a list with only names we have no token for
  // (or no list at all) says nothing we can judge a pattern source by
  const acceptsNone = Array.isArray(inputs.protocols) && inputs.protocols.length === 0;
  const inputProtocols = inputTokens.length > 0 || acceptsNone ? inputTokens : null;

  let outputConnector: OutputConnector | null = null;
  const connector = outputs.connector;
  if (typeof connector === 'string' && connector.trim()) {
    outputConnector = { label: connector.trim() };
  } else if (connector && typeof connector === 'object') {
    const c = dict(connector);
    const id = str(c.ref);
    const label = (id && graph?.names.get(`connectors/${id}`)) || id;
    if (label) outputConnector = { id, label, notes: str(c.notes) };
  }

  const firmware = strings(software.firmware);
  if (entry.wled_compatible === true && !firmware.some((f) => normalizeName(f) === 'wled')) {
    firmware.push('WLED');
  }

  const waterproof = dict(entry.case).waterproof;

  // A mains unit's power.voltage is its AC input; the pixels see the DC rail
  // of its built-in supply (power.output_voltage, a list when versions differ)
  const builtInSupply = power.ac === true;
  const rails = (
    Array.isArray(power.output_voltage) ? power.output_voltage : [power.output_voltage]
  )
    .map(nominalVoltage)
    .filter((v): v is number => v != null);
  const voltageMin = builtInSupply
    ? rails.length
      ? Math.min(...rails)
      : null
    : nominalVoltage(dict(power.voltage).min);
  const voltageMax = builtInSupply
    ? rails.length
      ? Math.max(...rails)
      : null
    : nominalVoltage(dict(power.voltage).max);

  const licenseTiers = buildLicenseTiers(entry.price);

  return {
    id: String(entry.id),
    kind: 'controller',
    path: `/${category}/${entry.id}`,
    ref,
    name: entry.name,
    aliases: searchNames(entry),
    image: imagePath(category, entry),
    status: str(entry.status),
    outputs: num(outputs.count) ?? (auxiliaryOnly ? 0 : null),
    maxPerOutput: num(pixels.max_per_output),
    maxTotal: num(pixels.max_total),
    clockedSupport,
    listedProtocols: strings(outputs.protocols),
    drives: outgoingIds(graph, ref, 'drives', PIXEL_ID),
    driveProtocols: [],
    inputProtocols,
    worksWithIds: outgoingIds(graph, ref, 'works-with', SOURCE_ID),
    inputs: Object.entries(dict(inputs.physical))
      .filter(([, v]) => v !== false && v != null)
      .map(([k]) => k),
    standalone: inputs.standalone === true,
    differential: outputs.differential === true,
    buffered: typeof driver.buffered === 'boolean' ? driver.buffered : null,
    dataVoltage: null,
    voltageMin,
    voltageMax,
    builtInSupply,
    boardAmps: parseQuantity(dict(power.current).max, 'current')?.value ?? null,
    outputAmps: parseQuantity(dict(outputs.current).max, 'current')?.value ?? null,
    outputFuse: str(outputs.fuse),
    outputFuseAmps: onlyAmps(str(outputs.fuse)),
    outputConnector,
    requiresHost: str(inputs.requires_host),
    hostIds: outgoingIds(graph, ref, 'host', BOARD_ID),
    fpsMax: num(data.fps),
    firmware,
    firmwareIds: outgoingIds(graph, ref, 'firmware', SOURCE_ID),
    waterproof:
      typeof waterproof === 'string' || typeof waterproof === 'boolean' ? waterproof : null,
    platformTokens: [],
    price: licenseTiers.length > 0 ? NO_PRICE : buildPrice(entry),
    licenseTiers,
  };
}

/**
 * Half of a controller: it only works on a host board (or computer) that has
 * to be bought with it.
 */
export function needsHost(
  option: Pick<ControllerOption, 'kind' | 'requiresHost' | 'hostIds'>
): boolean {
  return option.kind === 'adapter' || !!option.requiresHost || option.hostIds.length > 0;
}

/**
 * Cheapest first, unknown prices last, and everything that needs a host after
 * everything that doesn't: its price is only half of what it takes.
 */
export function byControllerPrice(
  a: { controller: Parameters<typeof needsHost>[0]; totalUSD: number | null },
  b: { controller: Parameters<typeof needsHost>[0]; totalUSD: number | null }
): number {
  const byHost = Number(needsHost(a.controller)) - Number(needsHost(b.controller));
  if (byHost !== 0) return byHost;
  if (a.totalUSD == null || b.totalUSD == null) {
    return Number(a.totalUSD == null) - Number(b.totalUSD == null);
  }
  return a.totalUSD - b.totalUSD;
}

/** Matrix-panel interfaces ("HUB75", "HUB75E", "HUB08"): rows of LEDs, not pixel strings */
const PANEL_INTERFACE = /^hub[\s-]?\d+[a-z]?$/i;

/**
 * Every output protocol it lists is a panel interface: it drives LED matrix
 * panels, which the designer doesn't lay out. Hardware that lists nothing,
 * or a pixel protocol alongside, is not panel-only.
 */
export function isPanelOnly(option: Pick<ControllerOption, 'listedProtocols'>): boolean {
  return (
    option.listedProtocols.length > 0 &&
    option.listedProtocols.every((protocol) => PANEL_INTERFACE.test(protocol.trim()))
  );
}

/**
 * Hardware the designer has no slot for, by its own record: it drives matrix
 * panels only, or its outputs block lists nothing but auxiliary outputs (a
 * DMX node, a show recorder). Hardware with no record of its outputs is
 * unknown, not excluded: it stays, with a note to check.
 */
export function drivesNoPixelStrings(
  option: Pick<ControllerOption, 'listedProtocols' | 'outputs'>
): boolean {
  return option.outputs === 0 || isPanelOnly(option);
}

/**
 * A shield, cape or HAT from /adapters: pixel outputs for a dev board. It is
 * offered once the database knows how many outputs it has and which board it
 * sits on (a `host` link to /microboards); the builder picks one of those
 * boards and it joins the parts list.
 *
 * `buffers` are the refs of the level converters that put 5 V logic on a
 * data line (see isDataBuffer); without it, any level converter counts.
 */
export function buildAdapterOption(
  entry: BaseEntry,
  graph?: RelationGraph,
  buffers?: ReadonlySet<string>
): ControllerOption | null {
  const base = buildControllerOption(entry, graph, 'adapters');
  if (base.outputs == null || base.outputs < 1 || base.hostIds.length === 0) return null;
  if (isPanelOnly(base)) return null;
  // Built around a buffer IC: its outputs are driven at that buffer's level
  const hasBuffer = (graph?.outgoing.get(base.ref) ?? []).some(
    (edge) =>
      edge.kind === 'uses' &&
      edge.to.startsWith('level-converters/') &&
      (buffers == null || buffers.has(edge.to))
  );
  return {
    ...base,
    id: `ad-${entry.id}`,
    kind: 'adapter',
    buffered: base.buffered ?? (hasBuffer ? true : null),
    requiresHost: str(entry.parent) ?? base.requiresHost ?? 'host board',
  };
}

/** Lower-case names a dev board answers to when software lists its platforms */
function boardTokens(entry: BaseEntry): string[] {
  const compute = dict(entry.compute);
  return [entry.name, ...strings(entry.aliases), str(compute.soc), str(compute.isa)]
    .filter((t): t is string => !!t)
    .map(normalizeName);
}

/**
 * The most 8-bit RGB pixels a board's memory can hold, at three bytes each. An
 * upper bound: the firmware needs some of the memory for itself.
 */
function pixelsInMemory(ram: unknown): number | null {
  const bytes = parseQuantity(ram, 'memory')?.value;
  // Memory comes in 1024s, whatever the data calls them
  return bytes == null ? null : Math.floor((bytes >= 1000 ? bytes * 1.024 : bytes) / 3);
}

/**
 * A bare microboard as a controller candidate: usable pixel outputs come from
 * io.max_outputs (firmware-documented); most other specs are honestly unknown
 * and surface as "verify" notes. Returns null when the board records no
 * pixel-output capability.
 */
export function buildBoardOption(entry: BaseEntry): ControllerOption | null {
  const io = dict(entry.io);
  const outputs = num(io.max_outputs);
  if (outputs == null || outputs < 1) return null;
  const power = dict(entry.power);
  const platformTokens = boardTokens(entry);

  return {
    id: `mb-${entry.id}`,
    kind: 'board',
    path: `/microboards/${entry.id}`,
    ref: `microboards/${entry.id}`,
    name: entry.name,
    aliases: searchNames(entry),
    image: imagePath('microboards', entry),
    status: str(entry.status),
    outputs,
    maxPerOutput: null,
    maxTotal: pixelsInMemory(dict(entry.compute).ram),
    clockedSupport: 'unknown',
    listedProtocols: [],
    drives: [],
    driveProtocols: [],
    inputProtocols: null,
    worksWithIds: [],
    inputs: [],
    standalone: false,
    differential: false,
    buffered: null,
    dataVoltage: nominalVoltage(power.gpio_voltage),
    voltageMin: looseVoltage(dict(power.voltage).min),
    voltageMax: looseVoltage(dict(power.voltage).max),
    builtInSupply: false,
    boardAmps: null,
    outputAmps: null,
    outputFuseAmps: null,
    outputConnector: null,
    hostIds: [],
    fpsMax: null,
    firmware: [],
    firmwareIds: [],
    waterproof: null,
    platformTokens,
    price: buildPrice(entry),
    licenseTiers: [],
  };
}

/**
 * A dev board as the thing a controller plugs into (a cape's BeagleBone, a
 * HAT's Raspberry Pi). Every board qualifies, with or without recorded pixel
 * outputs of its own.
 */
export interface HostOption {
  /** `mb-<slug>`, matching the ids in ControllerOption.hostIds */
  id: string;
  path: string;
  name: string;
  image?: string;
  status?: string;
  /** Logic level of its pins, when recorded */
  dataVoltage: number | null;
  /** Names software platforms are matched against */
  platformTokens: string[];
  price: PriceInfo;
}

export function buildHostOption(entry: BaseEntry): HostOption {
  return {
    id: `mb-${entry.id}`,
    path: `/microboards/${entry.id}`,
    name: entry.name,
    image: imagePath('microboards', entry),
    status: str(entry.status),
    dataVoltage: nominalVoltage(dict(entry.power).gpio_voltage),
    platformTokens: boardTokens(entry),
    price: buildPrice(entry),
  };
}

/**
 * What an adapter takes from the boards it plugs into, before one is chosen:
 * firmware that runs on any of them counts, and unbuffered outputs have a
 * known level only when every board agrees. withHost narrows this to one.
 */
function withHosts(adapter: ControllerOption, hosts: Map<string, HostOption>): ControllerOption {
  const known = adapter.hostIds.map((id) => hosts.get(id)).filter((h): h is HostOption => !!h);
  // Boards still on sale first: the first is the default host of a design
  const ordered = [...known].sort(
    (a, b) => Number(isRetired(a.status)) - Number(isRetired(b.status))
  );
  const levels = [...new Set(known.map((h) => h.dataVoltage))];
  return {
    ...adapter,
    hostIds: ordered.map((h) => h.id),
    platformTokens: [...new Set(known.flatMap((h) => h.platformTokens))],
    // Outputs recorded as unbuffered are the board's own pins: their level is
    // known when every host agrees. Unrecorded stays unknown — most adapters
    // exist to add a 5 V buffer, so assuming 3.3 V would cry wolf.
    dataVoltage: adapter.buffered === false && levels.length === 1 ? levels[0] : null,
  };
}

/**
 * A controller as it behaves on one host board: the firmware it can run is
 * that board's, and so is the logic level of outputs recorded as unbuffered
 * (they are the board's own pins). Buffered or unrecorded outputs keep what
 * the controller records.
 */
export function withHost(controller: ControllerOption, host: HostOption): ControllerOption {
  return {
    ...controller,
    hostName: host.name,
    platformTokens: host.platformTokens,
    dataVoltage: controller.buffered === false ? host.dataVoltage : controller.dataVoltage,
  };
}

// ---------------------------------------------------------------------------
// Level shifters

export interface ShifterOption {
  id: string;
  path: string;
  name: string;
  image?: string;
  status?: string;
  /** Data lines one part converts */
  channels: number | null;
  /** Highest output-side supply it takes */
  maxVoltage: number | null;
  /** IC packages it comes in, as recorded ("DIP-14", "SOIC-14"); none for boards */
  packages: string[];
  /** Lowest input it reads as high when powered for 5 V output (datasheet VIH) */
  inputHighMin: number | null;
  /**
   * Outputs strong enough to drive a cable; false for translators made for
   * short links between chips (pass-gate parts with pull-ups, auto-direction
   * parts that drive through a series resistor)
   */
  buffered: boolean | null;
  /** Works on differential pairs (a line receiver, an RS-485 transceiver): not a logic-level buffer */
  differential: boolean;
  price: PriceInfo;
}

export function buildShifterOption(entry: BaseEntry): ShifterOption {
  const io = dict(entry.io);
  const el = dict(entry.electrical);
  const physical = dict(entry.physical);
  // ICs record their supply range ("1.65-5.5V"); boards only a maximum
  const supply = parseQuantity(el.supply_voltage, 'voltage');
  const packages = Array.isArray(physical.packages) ? physical.packages.map(String) : [];
  return {
    id: String(entry.id),
    path: `/level-converters/${entry.id}`,
    name: entry.name,
    image: imagePath('level-converters', entry),
    status: str(entry.status),
    channels: num(io.channels),
    maxVoltage: supply ? (supply.max ?? supply.value) : looseVoltage(el.max_voltage),
    packages,
    inputHighMin: nominalVoltage(el.input_high_voltage),
    // A part that senses direction by itself has to let the other side
    // overdrive it, so its outputs are weak by design: no recorded
    // `buffered` needed to know that
    buffered:
      typeof io.buffered === 'boolean' ? io.buffered : io.direction === 'auto' ? false : null,
    differential: io.differential === true || /differential/i.test(entry.name),
    price: buildPrice(entry),
  };
}

/**
 * Can this part put the pixels' 5 V logic on a data line? An adapter built
 * around one sends data at that level. An RS-485 transceiver on the same
 * board is there for DMX, and says nothing about the pixel outputs.
 */
export function isDataBuffer(shifter: ShifterOption): boolean {
  return !shifter.differential && (shifter.maxVoltage == null || shifter.maxVoltage >= 4.5);
}

// ---------------------------------------------------------------------------
// Connectors

export interface ConnectorOption {
  id: string;
  path: string;
  name: string;
  /** Other names it goes by, as recorded; search finds it by them */
  aliases?: string[];
  image?: string;
  status?: string;
  pinsMin: number | null;
  pinsMax: number | null;
  /** Current rating per contact */
  contactAmps: number | null;
  maxVoltage: number | null;
  /** Second digit pair of the IP code as a number (IP67 -> 67); best case when a range */
  ip: number | null;
  ipText?: string;
  locking?: string;
  wireToWire: boolean | null;
  panelMount: boolean | null;
  price: PriceInfo;
}

/** Best IP rating mentioned in a rating string ("IP20-IP65" -> 65) */
export function parseIp(text: string | undefined): number | null {
  if (!text) return null;
  const codes = [...text.matchAll(/IP\s?(\d{2})/gi)].map((m) => parseInt(m[1], 10));
  return codes.length ? Math.max(...codes) : null;
}

export function buildConnectorOption(entry: BaseEntry): ConnectorOption {
  const ratings = dict(entry.ratings);
  const mech = dict(entry.mechanical);
  const ipText = str(ratings.ip_rating);
  return {
    id: String(entry.id),
    path: `/connectors/${entry.id}`,
    name: entry.name,
    aliases: searchNames(entry),
    image: imagePath('connectors', entry),
    status: str(entry.status),
    pinsMin: num(mech.min_pins),
    pinsMax: num(mech.max_pins),
    contactAmps: looseCurrent(ratings.max_current),
    maxVoltage: looseVoltage(ratings.max_voltage),
    ip: parseIp(ipText),
    ipText,
    locking: str(mech.locking),
    wireToWire: typeof mech.wire_to_wire === 'boolean' ? mech.wire_to_wire : null,
    panelMount: typeof mech.panel_mount === 'boolean' ? mech.panel_mount : null,
    price: buildPrice(entry),
  };
}

// ---------------------------------------------------------------------------
// Pattern sources (software that generates the patterns)

export interface SourceOption {
  id: string;
  path: string;
  name: string;
  /** Other names it goes by, as recorded; search finds it by them */
  aliases?: string[];
  /** Other names it goes by ("FPP"), normalized */
  nameKeys: string[];
  status?: string;
  /** Where it runs, for display ("All OS", "Raspberry Pi") */
  platforms: string[];
  /** Hardware it runs ON (ESP32, Raspberry Pi …): firmware-style sources */
  hardware: string[];
  /** Protocol tokens it can send to a controller */
  outputProtocols: string[];
  /** Its price; no tiers when the database has no figure for it */
  price: PriceInfo;
  license: string | null;
  /** Derived from the license: true FOSS, false proprietary, null unknown */
  foss: boolean | null;
}

export function buildSourceOption(entry: BaseEntry): SourceOption {
  const outputs = dict(entry.outputs);
  const protocols = outputs.protocols;
  const outputProtocols: string[] = [];
  if (protocols && typeof protocols === 'object' && !Array.isArray(protocols)) {
    for (const [key, value] of Object.entries(protocols)) {
      // Values mark direction: Output/Both/true can drive controllers;
      // Input-only entries consume the protocol instead.
      if (value === 'Input' || value === false || value == null) continue;
      const token = protocolToken(key);
      if (token && !outputProtocols.includes(token)) outputProtocols.push(token);
    }
  }
  const platforms = dict(entry.platforms);

  return {
    id: String(entry.id),
    path: `/pattern-drivers/${entry.id}`,
    name: entry.name,
    aliases: searchNames(entry),
    nameKeys: [entry.name, ...strings(entry.aliases)].map(normalizeName),
    status: str(entry.status),
    platforms: flattenPlatforms(entry.platforms),
    hardware: strings(platforms.hardware),
    outputProtocols,
    price: buildPrice(entry),
    license: str(entry.license) ?? null,
    foss: typeof entry.foss === 'boolean' ? entry.foss : null,
  };
}

/**
 * Sources that can neither send a control protocol nor run on a board give
 * the designer nothing to check against, so it doesn't offer them.
 */
export function isUsableSource(source: SourceOption): boolean {
  return source.outputProtocols.length > 0 || source.hardware.length > 0;
}

// ---------------------------------------------------------------------------
// Power parts: supplies, fuses, fuse holders and blocks, wire

export interface SupplyOption {
  id: string;
  path: string;
  name: string;
  image?: string;
  status?: string;
  /** enclosed, sealed, desktop, wall-plug … (database `form`) */
  form?: string;
  /** Nominal DC output */
  voltage: number;
  /** Rated continuous output current; on 120 V mains, when it gives less there */
  amps: number;
  /** Rated continuous output power; on 120 V mains, when it gives less there */
  watts: number;
  /** Rated power on 230 V mains, for a supply that gives less on 120 V; null = the same on both */
  watts230: number | null;
  /** Best IP code as a number (IP67 -> 67); null = none recorded */
  ip: number | null;
  ipText?: string;
  /** Typical efficiency as a fraction; null = not recorded */
  efficiency: number | null;
  /** Active power-factor correction; null = not recorded */
  pfc: boolean | null;
  /** Current it takes from the mains at full load, as its maker states it (at 115 V, unless it runs on 230 V only) */
  inputAmps: number | null;
  /** Cooled by a built-in fan */
  fan: boolean;
  /** The one kind of mains it runs on; null = both, or no input range recorded */
  mainsOnly: Mains | null;
  price: PriceInfo;
}

/** Mains by its nominal voltage: 120 stands for 100-127 V, 230 for 220-240 V */
export type Mains = 120 | 230;

/** The one kind of mains an AC input range covers; null when it covers both, or isn't recorded */
function onlyMains(input: unknown): Mains | null {
  const range = parseQuantity(input, 'voltage');
  if (range?.max == null) return null;
  if (range.max < 220) return 120;
  return range.value > 127 ? 230 : null;
}

/** Null when the entry records neither its voltage nor enough to tell its power */
export function buildSupplyOption(entry: BaseEntry): SupplyOption | null {
  const output = dict(entry.output);
  const voltage = looseVoltage(output.voltage);
  const ratedAmps = looseCurrent(output.current);
  const ratedWatts = parseQuantity(output.power, 'power')?.value ?? null;
  if (voltage == null || voltage <= 0) return null;
  const fullWatts = ratedWatts ?? (ratedAmps != null ? ratedAmps * voltage : null);
  const fullAmps = ratedAmps ?? (ratedWatts != null ? ratedWatts / voltage : null);
  if (fullWatts == null || fullAmps == null || fullWatts <= 0) return null;
  // The design doesn't say which mains it has, so it counts on the lower rating
  const lowWatts = parseQuantity(output.power_120v, 'power')?.value ?? null;
  const reduced = lowWatts != null && lowWatts > 0 && lowWatts < fullWatts;
  const watts = reduced ? lowWatts : fullWatts;
  const amps = reduced ? (fullAmps * lowWatts) / fullWatts : fullAmps;
  const ipText = str(entry.ip_rating);
  const percent = num(entry.efficiency);
  const input = dict(entry.input);
  return {
    id: String(entry.id),
    path: `/power-supplies/${entry.id}`,
    name: entry.name,
    image: imagePath('power-supplies', entry),
    status: str(entry.status),
    form: str(entry.form),
    voltage,
    amps,
    watts,
    watts230: reduced ? fullWatts : null,
    ip: parseIp(ipText),
    ipText,
    efficiency: percent != null ? percent / 100 : null,
    pfc: typeof input.pfc === 'boolean' ? input.pfc : null,
    inputAmps: looseCurrent(input.current),
    fan: entry.cooling === 'fan',
    mainsOnly: onlyMains(input.voltage),
    price: buildPrice(entry),
  };
}

/** A supply that plugs into the wall: no mains wiring to do */
export function isPlugIn(supply: Pick<SupplyOption, 'form'>): boolean {
  return supply.form === 'desktop' || supply.form === 'wall-plug';
}

export interface FuseOption {
  id: string;
  path: string;
  name: string;
  image?: string;
  status?: string;
  /** Fuse size: "ATO", "Mini" … (database `fuse_type`) */
  fuseType: string;
  /** Every current rating the series comes in, ascending */
  ratings: number[];
  /** DC voltage rating; null = not recorded */
  maxVoltage: number | null;
  /** Price of one fuse (one rating of the series) */
  price: PriceInfo;
}

export interface HolderOption {
  id: string;
  path: string;
  name: string;
  image?: string;
  status?: string;
  /** holder: takes one fuse, in line with a wire. block: several fuses on one positive bus */
  kind: 'holder' | 'block';
  /** Fuse size it takes */
  fuseType: string;
  /** Fuses it holds */
  circuits: number;
  /** Largest fuse one circuit is rated for */
  maxAmps: number | null;
  /** Blocks: the most the whole block may carry */
  maxTotalAmps: number | null;
  maxVoltage: number | null;
  ip: number | null;
  ipText?: string;
  price: PriceInfo;
}

function fuseBase(entry: BaseEntry) {
  return {
    id: String(entry.id),
    path: `/fuses/${entry.id}`,
    name: entry.name,
    image: imagePath('fuses', entry),
    status: str(entry.status),
    maxVoltage: looseVoltage(dict(entry.electrical).max_voltage),
    price: buildPrice(entry),
  };
}

/** A fuse series; null for holders and blocks, and for a series with no ratings recorded */
export function buildFuseOption(entry: BaseEntry): FuseOption | null {
  const fuseType = str(entry.fuse_type);
  const ratings = (Array.isArray(entry.current_ratings) ? entry.current_ratings : [])
    .map(num)
    .filter((r): r is number => r != null && r > 0)
    .sort((a, b) => a - b);
  if (entry.kind !== 'fuse' || !fuseType || ratings.length === 0) return null;
  return { ...fuseBase(entry), fuseType, ratings };
}

/** A fuse holder or fuse block; null for fuses, and when the fuse size it takes isn't recorded */
export function buildHolderOption(entry: BaseEntry): HolderOption | null {
  const fuseType = str(entry.fuse_type);
  if ((entry.kind !== 'holder' && entry.kind !== 'block') || !fuseType) return null;
  const electrical = dict(entry.electrical);
  const ipText = str(entry.ip_rating);
  return {
    ...fuseBase(entry),
    kind: entry.kind,
    fuseType,
    circuits: Math.max(1, num(entry.circuits) ?? 1),
    maxAmps: looseCurrent(electrical.max_current),
    maxTotalAmps: looseCurrent(electrical.max_total_current),
    ip: parseIp(ipText),
    ipText,
  };
}

export interface WireOption {
  id: string;
  path: string;
  name: string;
  image?: string;
  status?: string;
  /** Conductor size as an AWG number */
  awg: number;
  /** Insulated conductors in the cable: 2 carries a feed and its return */
  conductors: number;
  /** copper, tinned copper, copper-clad aluminum, aluminum */
  material?: string;
  /** Resistance of one conductor as the maker states it; null = not recorded */
  ohmsPerMeter: number | null;
  /** The maker's continuous current rating; null = not recorded */
  amps: number | null;
  maxVoltage: number | null;
  /** Length of the spool the price is for */
  spoolMeters: number | null;
  /** Rated by its maker for outdoor or wet use; null = not recorded */
  outdoor: boolean | null;
  /** Price of one spool */
  price: PriceInfo;
}

/** Null when the entry doesn't record its gauge */
export function buildWireOption(entry: BaseEntry): WireOption | null {
  const conductor = dict(entry.conductor);
  const electrical = dict(entry.electrical);
  const awg = num(conductor.gauge);
  if (awg == null) return null;
  return {
    id: String(entry.id),
    path: `/wire/${entry.id}`,
    name: entry.name,
    image: imagePath('wire', entry),
    status: str(entry.status),
    awg,
    conductors: Math.max(1, num(entry.conductors) ?? 1),
    material: str(conductor.material),
    ohmsPerMeter: parseQuantity(electrical.resistance, 'resistance')?.value ?? null,
    amps: looseCurrent(electrical.ampacity),
    maxVoltage: looseVoltage(electrical.max_voltage),
    spoolMeters: parseQuantity(entry.spool_length, 'length')?.value ?? null,
    outdoor: typeof entry.outdoor === 'boolean' ? entry.outdoor : null,
    price: buildPrice(entry),
  };
}

/** Copper all the way through: aluminum and copper-clad aluminum carry less at the same gauge */
export function isCopper(wire: Pick<WireOption, 'material'>): boolean {
  return wire.material == null || wire.material === 'copper' || wire.material === 'tinned copper';
}

// ---------------------------------------------------------------------------
// The catalog

export interface Catalog {
  /** Integrated pixels first, then driver ICs; each sorted by name */
  pixels: PixelOption[];
  /** Controllers and dev boards */
  controllers: ControllerOption[];
  /** Every dev board, for controllers that need a host */
  hosts: HostOption[];
  shifters: ShifterOption[];
  connectors: ConnectorOption[];
  sources: SourceOption[];
  supplies: SupplyOption[];
  /** Fuse series */
  fuses: FuseOption[];
  /** Fuse holders and fuse blocks */
  holders: HolderOption[];
  wires: WireOption[];
}

function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, 'en', { numeric: true });
}

function present<T>(list: (T | null)[]): T[] {
  return list.filter((item): item is T => item !== null);
}

/** Build every option list from loaded categories and the relation graph */
export function buildCatalog(db: Database, graph?: RelationGraph): Catalog {
  const entries = (category: string) => db.get(category) ?? [];
  const boards = entries('microboards')
    .map(buildBoardOption)
    .filter((b): b is ControllerOption => b !== null);
  const pixels = [
    ...entries('pixels').map(buildPixelOption).sort(byName),
    ...entries('pixel-ics').map(buildPixelIcOption).sort(byName),
  ];

  for (const pixel of pixels) {
    pixel.protocols = (graph?.protocolsOf.get(pixel.ref) ?? []).map((id) => ({
      id,
      name: graph?.names.get(`protocols/${id}`) ?? id,
    }));
  }

  // A controller that lists one part can drive the others that take the same
  // protocol (SK6812 takes the WS2812's)
  const withProtocols = (option: ControllerOption): ControllerOption => {
    if (!graph) return option;
    const named = (graph.outgoing.get(option.ref) ?? [])
      .filter((edge) => edge.kind === 'drives')
      .map((edge) => edge.to);
    option.driveProtocols = [...namedProtocols(graph, named)];
    return option;
  };
  const controllers = entries('controllers')
    .map((e) => withProtocols(buildControllerOption(e, graph)))
    .filter((c) => !drivesNoPixelStrings(c));

  const shifters = entries('level-converters').map(buildShifterOption).sort(byName);
  const buffers = new Set(shifters.filter(isDataBuffer).map((s) => `level-converters/${s.id}`));

  const hosts = entries('microboards').map(buildHostOption).sort(byName);
  const hostIndex = new Map(hosts.map((h) => [h.id, h]));
  const adapters = entries('adapters')
    .map((e) => buildAdapterOption(e, graph, buffers))
    .filter((a): a is ControllerOption => a !== null)
    .map((a) => withProtocols(withHosts(a, hostIndex)))
    // Every host has left the database: nothing to plug it into
    .filter((a) => a.hostIds.length > 0);

  return {
    pixels,
    controllers: [...controllers.sort(byName), ...adapters.sort(byName), ...boards.sort(byName)],
    hosts,
    shifters,
    connectors: entries('connectors').map(buildConnectorOption).sort(byName),
    sources: entries('pattern-drivers').map(buildSourceOption).filter(isUsableSource).sort(byName),
    supplies: present(entries('power-supplies').map(buildSupplyOption)).sort(byName),
    fuses: present(entries('fuses').map(buildFuseOption)).sort(byName),
    holders: present(entries('fuses').map(buildHolderOption)).sort(byName),
    wires: present(entries('wire').map(buildWireOption)).sort(byName),
  };
}

/** Id -> option lookups for a catalog (built once on the client) */
export interface CatalogIndex {
  pixels: Map<string, PixelOption>;
  controllers: Map<string, ControllerOption>;
  hosts: Map<string, HostOption>;
  shifters: Map<string, ShifterOption>;
  connectors: Map<string, ConnectorOption>;
  sources: Map<string, SourceOption>;
  supplies: Map<string, SupplyOption>;
  fuses: Map<string, FuseOption>;
  holders: Map<string, HolderOption>;
  wires: Map<string, WireOption>;
}

export function indexCatalog(catalog: Catalog): CatalogIndex {
  const index = <T extends { id: string }>(list: T[]) => new Map(list.map((o) => [o.id, o]));
  return {
    pixels: index(catalog.pixels),
    controllers: index(catalog.controllers),
    hosts: index(catalog.hosts),
    shifters: index(catalog.shifters),
    connectors: index(catalog.connectors),
    sources: index(catalog.sources),
    supplies: index(catalog.supplies),
    fuses: index(catalog.fuses),
    holders: index(catalog.holders),
    wires: index(catalog.wires),
  };
}
