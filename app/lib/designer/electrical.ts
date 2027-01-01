/**
 * Power planning: how much a design draws, what supply it wants, where to
 * inject power, and what fuse and wire each feed needs.
 *
 * Two different numbers matter and are kept apart on purpose:
 *  - MAX (full white): every channel of every pixel fully on. Wiring and
 *    fuses have to survive this even if software misbehaves, so the safety
 *    warnings key off it.
 *  - DESIGN: max × the brightness the builder limits the show to. Supplies,
 *    feeds, fuses and wire are sized for this.
 *
 * The constants below are rules of thumb, not physics, except the copper wire
 * table. Each is named so the UI can state the assumption next to the result.
 */

import type { PixelOption, SupplyOption } from './catalog';
import { layoutTotal, stringLengths, type Layout } from './design';

/** Run a supply at no more than this fraction of its rating */
export const SUPPLY_LOAD_FACTOR = 0.8;
/** Largest single supply worth recommending, as output current on its rail */
export const SUPPLY_MAX_AMPS = 60;
/** Voltage a feed wire may lose, as a fraction of the rail */
export const WIRE_DROP_FRACTION = 0.05;
/**
 * Resistance of a meter of LED strip, both conductors together. Worked out
 * from Pololu's measurements of 5 V strips at full white, fed from one end
 * (https://www.pololu.com/product/2554): 0.5 m lost 0.2 V at 3.3 A, 1 m lost
 * 0.2 V at 1.5 A and 0.6 V at 3.0 A, 2 m lost 0.8 V at 2.9 A and 1.4 V at
 * 4.7 A. Evenly spread pixels lose half of current × resistance, which makes
 * those 0.24 to 0.40 Ω per meter. (Their 5 m strip dimmed too much along the
 * way to work out.) Heavier copper does better.
 */
export const STRIP_OHMS_PER_METER = 0.3;
/**
 * Voltage a strip may lose in its own copper, as a fraction of the rail. With
 * the feed wire's share a 5 V pixel still gets 4.25 V; near 4 V blue and green
 * fade first, and white turns orange.
 */
export const STRIP_DROP_FRACTION = 0.1;
/**
 * Pixels per meter of the strips on sale, sparsest first. A bare driver IC runs
 * several LEDs as one pixel (usually 3 at 12 V, 6 at 24 V), so its strips have
 * fewer pixels than LEDs.
 */
export function stripDensities(pixel: Pick<PixelOption, 'kind'> | null): number[] {
  return pixel?.kind === 'ic' ? [10, 20, 30, 60] : [30, 60, 96, 144];
}
/** A fuse is rated this much above its load so it doesn't nuisance-blow */
export const FUSE_MARGIN = 1.25;
/** Above this, wire gauge, fusing and injection start to matter */
export const POWER_ADVISORY_WATTS = 20;
/** Above this, mistakes start fires */
export const POWER_STRONG_WATTS = 200;

/** Supply ratings that are easy to buy, in watts */
const SUPPLY_SIZES = [
  10, 15, 25, 35, 50, 75, 100, 150, 200, 250, 300, 350, 450, 500, 600, 750, 1000, 1500, 2000,
];

/** Standard automotive blade-fuse ratings, in amps */
export const FUSE_SIZES = [1, 2, 3, 4, 5, 7.5, 10, 15, 20, 25, 30, 40];

/** One wire a feed can be run in */
export interface WireRow {
  awg: number;
  /** Resistance of one conductor */
  ohmsPerMeter: number;
  /** Continuous current it is rated for */
  amps: number;
  /** The database wire this row stands for; absent for a bare gauge */
  wireId?: string;
}

/**
 * Copper wire by gauge: resistance per meter at 20 °C (exact, from the AWG
 * definition) and a conservative continuous rating (flexible-cord ratings for
 * two loaded conductors from 18 AWG up; common hook-up-wire figures below).
 */
export const WIRE_GAUGES: WireRow[] = [
  { awg: 22, ohmsPerMeter: 0.05296, amps: 3 },
  { awg: 20, ohmsPerMeter: 0.03331, amps: 5 },
  { awg: 18, ohmsPerMeter: 0.02095, amps: 10 },
  { awg: 16, ohmsPerMeter: 0.01317, amps: 13 },
  { awg: 14, ohmsPerMeter: 0.008286, amps: 18 },
  { awg: 12, ohmsPerMeter: 0.005211, amps: 25 },
  { awg: 10, ohmsPerMeter: 0.003277, amps: 30 },
  { awg: 8, ohmsPerMeter: 0.002061, amps: 40 },
];

/** Resistance of one meter of copper at a gauge, at 20 °C, from the AWG definition */
export function copperOhmsPerMeter(awg: number): number {
  const diameterMm = 0.127 * 92 ** ((36 - awg) / 39);
  return 1.724e-8 / ((Math.PI / 4) * (diameterMm / 1000) ** 2);
}

/** The conservative rating above for a gauge; null for a gauge the table leaves out */
export function gaugeAmps(awg: number): number | null {
  return WIRE_GAUGES.find((g) => g.awg === awg)?.amps ?? null;
}

export interface PowerSettings {
  /** Percent of full white to size for (1–100) */
  brightness: number;
  /** Most current one power feed should carry */
  feedAmps: number;
  /** One-way feed wire length in meters */
  wireMeters: number;
  /** Fuse ratings on offer, ascending; the standard blade sizes when absent */
  fuseSizes?: number[];
  /** Wires on offer, thinnest first; bare copper gauges when absent */
  wires?: WireRow[];
}

// ---------------------------------------------------------------------------
// Per pixel

/**
 * Full-white current of one pixel, in amps on its LED rail: every channel's
 * current added up, or the one current a series part passes through all of
 * its dice. A figure that comes from the maker's whole-pixel power holds the
 * power, not the current, when the builder picks another rail.
 */
export function pixelMaxAmps(pixel: PixelOption, voltage = pixel.voltage ?? 5): number {
  const amps = pixel.series ? pixel.channelAmps : pixel.channelAmps * pixel.channels;
  return pixel.ampsBasis === 'pixel wattage' ? (amps * (pixel.voltage ?? 5)) / voltage : amps;
}

/** Full-white power of one pixel at the given rail voltage */
export function pixelMaxWatts(pixel: PixelOption, voltage: number): number {
  return pixelMaxAmps(pixel, voltage) * voltage;
}

/** Rail voltage a group runs at: the builder's choice, else the pixel's, else 5 V */
export function effectiveVoltage(pixel: PixelOption | null, chosen: number | null): number {
  if (pixel && chosen != null && pixel.voltageChoices.includes(chosen)) return chosen;
  return pixel?.voltage ?? 5;
}

// ---------------------------------------------------------------------------
// Fuses and wire

/** Smallest fuse on offer that carries `amps` with margin; null = beyond the range */
export function fuseFor(amps: number, sizes: number[] = FUSE_SIZES): number | null {
  const needed = amps * FUSE_MARGIN;
  return sizes.find((size) => size >= needed - 1e-9) ?? null;
}

export interface WireChoice {
  awg: number;
  /** The database wire chosen for the feed; absent for a bare gauge */
  wireId?: string;
  /** Current the wire is rated for */
  ratedAmps: number;
  /** Volts lost over the round trip at the feed's current */
  dropVolts: number;
  dropFraction: number;
  /** False when even the heaviest wire on offer can't meet both limits */
  ok: boolean;
  /** What forced this gauge: the fuse it must outlast, or voltage drop */
  limitedBy: 'ampacity' | 'voltage drop';
}

/**
 * Thinnest wire on offer that (a) is rated for the fuse protecting it and (b)
 * loses at most WIRE_DROP_FRACTION of the rail over the round trip. `table`
 * lists the wires thinnest first.
 */
export function wireFor(
  amps: number,
  fuseAmps: number | null,
  voltage: number,
  meters: number,
  table: WireRow[] = WIRE_GAUGES
): WireChoice {
  const mustCarry = Math.max(amps, fuseAmps ?? amps);
  const budget = voltage * WIRE_DROP_FRACTION;
  const choice = (row: WireRow, ok: boolean, limitedBy: WireChoice['limitedBy']): WireChoice => {
    const dropVolts = amps * row.ohmsPerMeter * meters * 2;
    return {
      awg: row.awg,
      wireId: row.wireId,
      ratedAmps: row.amps,
      dropVolts,
      dropFraction: dropVolts / voltage,
      ok,
      limitedBy,
    };
  };

  let firstRated: WireRow | undefined;
  for (const row of table) {
    if (row.amps < mustCarry - 1e-9) continue;
    firstRated ??= row;
    const fits = choice(row, true, row === firstRated ? 'ampacity' : 'voltage drop');
    if (fits.dropVolts <= budget) return fits;
  }
  const heaviest = table[table.length - 1];
  return choice(heaviest, false, heaviest.amps < mustCarry - 1e-9 ? 'ampacity' : 'voltage drop');
}

// ---------------------------------------------------------------------------
// Per string and per group

/** What a string on a strip loses in the strip's own copper */
export interface StripDrop {
  /** Length of the strip */
  meters: number;
  /** Volts lost at the pixel farthest from a feed, at the design current */
  dropVolts: number;
  dropFraction: number;
  /** The feeds are this close together because of this loss, not the current per feed */
  limits: boolean;
}

export interface StringPower {
  /** Pixels on this string */
  pixels: number;
  /** How many strings in the group have this length */
  count: number;
  maxAmps: number;
  designAmps: number;
  /** Power feed points along the string: the start, then the end, then evenly in between */
  feeds: number;
  /** Design current through the busiest feed */
  feedAmps: number;
  /** Pixels between two neighboring feeds; the whole string when it has one */
  spacing: number;
  /** Loss in the strip's copper; null when its pixels per meter aren't given */
  strip: StripDrop | null;
  /** Suggested fuse per feed; null when one feed is too big to fuse sensibly */
  fuseAmps: number | null;
  wire: WireChoice;
}

export interface GroupPower {
  pixels: number;
  voltage: number;
  pixelMaxAmps: number;
  pixelMaxWatts: number;
  maxWatts: number;
  designWatts: number;
  /** Design current on the rail */
  designAmps: number;
  /** All pixels dark; null when the pixel records no quiescent current */
  idleWatts: number | null;
  /** One row per distinct string length, longest first */
  strings: StringPower[];
  longest: StringPower;
  /** Feed points across every string of the group */
  totalFeeds: number;
}

/**
 * Feeds a string needs so that none carries more than `limit`. The strip's own
 * copper joins them, so a feed serves the pixels on both sides of it: with the
 * feeds at both ends and evenly in between, each section's current splits
 * between its two feeds. An end feed has one section and the others have two,
 * so the busiest carries a whole section. Two feeds have one section to share.
 */
function feedsForCurrent(amps: number, limit: number): number {
  if (amps <= limit + 1e-9) return 1;
  if (amps <= limit * 2 + 1e-9) return 2;
  return Math.ceil(amps / limit - 1e-9) + 1;
}

/** Current through the busiest of a string's feeds (see feedsForCurrent) */
function busiestFeed(amps: number, feeds: number): number {
  return feeds <= 2 ? amps / feeds : amps / (feeds - 1);
}

/**
 * Volts a strip loses in its own copper at the pixel farthest from a feed.
 * The current thins out along the strip as the pixels take their share, so a
 * strip fed at one end loses half of what the full current would over its
 * whole length. Fed at both ends it is two halves, each with half the current
 * over half the length: a quarter of that.
 */
export function stripDropVolts(amps: number, meters: number, feeds: number): number {
  const oneEnd = (amps * STRIP_OHMS_PER_METER * meters) / 2;
  return feeds <= 1 ? oneEnd : oneEnd / (4 * (feeds - 1) ** 2);
}

/** Feeds a strip needs so that it loses at most `budget` volts in its own copper */
function feedsForStrip(amps: number, meters: number, budget: number): number {
  if (stripDropVolts(amps, meters, 1) <= budget + 1e-9) return 1;
  // The loss falls with the square of the number of sections
  return Math.ceil(Math.sqrt(stripDropVolts(amps, meters, 2) / budget) - 1e-9) + 1;
}

/** `perMeter` is the strip's pixels per meter; without it the strip's own loss isn't counted */
export function planString(
  pixels: number,
  count: number,
  ampsPerPixel: number,
  voltage: number,
  settings: PowerSettings,
  perMeter: number | null = null
): StringPower {
  const maxAmps = pixels * ampsPerPixel;
  const designAmps = (maxAmps * settings.brightness) / 100;
  const forCurrent = feedsForCurrent(designAmps, settings.feedAmps);
  const meters = perMeter != null ? pixels / perMeter : null;
  const forStrip =
    meters != null ? feedsForStrip(designAmps, meters, voltage * STRIP_DROP_FRACTION) : 1;
  const feeds = Math.max(forCurrent, forStrip);
  const feedAmps = busiestFeed(designAmps, feeds);
  const dropVolts = meters != null ? stripDropVolts(designAmps, meters, feeds) : 0;
  const fuseAmps = fuseFor(feedAmps, settings.fuseSizes);
  return {
    pixels,
    count,
    maxAmps,
    designAmps,
    feeds,
    feedAmps,
    spacing: Math.ceil(pixels / Math.max(1, feeds - 1)),
    strip:
      meters != null
        ? { meters, dropVolts, dropFraction: dropVolts / voltage, limits: forStrip > forCurrent }
        : null,
    fuseAmps,
    wire: wireFor(feedAmps, fuseAmps, voltage, settings.wireMeters, settings.wires),
  };
}

/** Design current through the busiest feed of any string: a shorter string can have fewer feeds, and more in each */
export function busiestFeedAmps(power: GroupPower): number {
  return Math.max(...power.strings.map((s) => s.feedAmps));
}

export function planGroup(
  pixel: PixelOption,
  layout: Layout,
  voltage: number,
  settings: PowerSettings,
  perMeter: number | null = null
): GroupPower {
  const pixels = layoutTotal(layout);
  const ampsPerPixel = pixelMaxAmps(pixel, voltage);
  const wattsPerPixel = ampsPerPixel * voltage;

  const byLength = new Map<number, number>();
  for (const length of stringLengths(layout)) {
    byLength.set(length, (byLength.get(length) ?? 0) + 1);
  }
  const strings = [...byLength.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([length, count]) => planString(length, count, ampsPerPixel, voltage, settings, perMeter));

  const maxWatts = pixels * wattsPerPixel;
  const designWatts = (maxWatts * settings.brightness) / 100;
  return {
    pixels,
    voltage,
    pixelMaxAmps: ampsPerPixel,
    pixelMaxWatts: wattsPerPixel,
    maxWatts,
    designWatts,
    designAmps: designWatts / voltage,
    idleWatts: pixel.quiescentAmps != null ? pixel.quiescentAmps * voltage * pixels : null,
    strings,
    longest: strings[0],
    totalFeeds: strings.reduce((sum, s) => sum + s.feeds * s.count, 0),
  };
}

// ---------------------------------------------------------------------------
// Rails and supplies

export interface SupplyPlan {
  count: number;
  /** Rating of each supply in watts */
  watts: number;
}

/**
 * Supplies for one rail: enough capacity that the design load sits at
 * SUPPLY_LOAD_FACTOR or below, split into several units once a single one
 * would have to deliver more than SUPPLY_MAX_AMPS.
 */
export function planSupply(designWatts: number, voltage: number): SupplyPlan {
  const needed = designWatts / SUPPLY_LOAD_FACTOR;
  const largestPractical =
    [...SUPPLY_SIZES].reverse().find((size) => size <= SUPPLY_MAX_AMPS * voltage) ??
    SUPPLY_SIZES[0];
  const count = Math.max(1, Math.ceil(needed / largestPractical - 1e-9));
  const each = needed / count;
  const watts = SUPPLY_SIZES.find((size) => size >= each - 1e-9) ?? largestPractical;
  return { count, watts };
}

/** Strings that draw the same power */
export interface StringLoad {
  /** Design power of one string */
  watts: number;
  count: number;
}

/**
 * Supplies it takes to give each one whole strings at SUPPLY_LOAD_FACTOR or
 * below (largest string first, into the first supply with room); null when a
 * string is more than one supply can run.
 */
export function wholeStringSupplies(loads: StringLoad[], supplyWatts: number): number | null {
  const room = supplyWatts * SUPPLY_LOAD_FACTOR + 1e-9;
  const supplies: number[] = [];
  for (const load of [...loads].sort((a, b) => b.watts - a.watts)) {
    if (load.watts > room) return null;
    for (let i = 0; i < load.count; i++) {
      const at = supplies.findIndex((used) => used + load.watts <= room);
      if (at < 0) supplies.push(load.watts);
      else supplies[at] += load.watts;
    }
  }
  return supplies.length;
}

/** Mains voltage the circuit check assumes: North American outlets, the harder case */
export const MAINS_VOLTS = 120;
/** A household circuit may carry this fraction of its breaker's rating for hours (NEC 210.20(A)) */
export const CIRCUIT_LOAD_FACTOR = 0.8;
/** Efficiency assumed for a supply that records none */
export const SUPPLY_EFFICIENCY = 0.85;
/** Power factor of a supply with active correction */
export const PFC_POWER_FACTOR = 0.95;
/**
 * Power factor assumed without it. Such a supply draws its current in short
 * peaks, about twice what its watts suggest: the makers' full-load figures in
 * the database work out to 0.42 to 0.55.
 */
export const PLAIN_POWER_FACTOR = 0.5;

/** What the mains check reads of a supply */
export type MainsDraw = Pick<
  SupplyOption,
  'watts' | 'efficiency' | 'pfc' | 'inputAmps' | 'mainsOnly'
>;

/**
 * Current a load takes from the wall at MAINS_VOLTS, through as many units of a
 * supply as it needs (null = no supply chosen). A maker's input current counts
 * only without power-factor correction: with it, makers print the worst case,
 * and the watts say more.
 */
export function mainsAmps(designWatts: number, supply: MainsDraw | null): number {
  if (supply && !supply.pfc && supply.inputAmps != null && supply.mainsOnly !== 230) {
    return (supply.inputAmps * designWatts) / supply.watts;
  }
  const factor = supply?.pfc ? PFC_POWER_FACTOR : PLAIN_POWER_FACTOR;
  return designWatts / ((supply?.efficiency ?? SUPPLY_EFFICIENCY) * factor * MAINS_VOLTS);
}

/** Circuits of a breaker size that a current needs for hours on end */
export function circuitsFor(amps: number, breakerAmps: number): number {
  return Math.ceil(amps / (breakerAmps * CIRCUIT_LOAD_FACTOR) - 1e-9);
}

export interface Rail {
  voltage: number;
  /** Indices of the groups on this rail */
  groups: number[];
  /** What its strings draw, one row per distinct string length of each group */
  strings: StringLoad[];
  pixels: number;
  maxWatts: number;
  designWatts: number;
  designAmps: number;
  /** Sum over the groups that record a quiescent current */
  idleWatts: number;
  supply: SupplyPlan;
  feeds: number;
}

export type PowerWarning = 'none' | 'advisory' | 'strong';

export interface SystemPower {
  rails: Rail[];
  pixels: number;
  maxWatts: number;
  designWatts: number;
  idleWatts: number;
  /** False when some group's pixel records no quiescent current */
  idleComplete: boolean;
  warning: PowerWarning;
}

export function powerWarning(maxWatts: number): PowerWarning {
  if (maxWatts > POWER_STRONG_WATTS) return 'strong';
  if (maxWatts > POWER_ADVISORY_WATTS) return 'advisory';
  return 'none';
}

/** Aggregate group plans into one supply rail per distinct voltage */
export function planSystem(groups: (GroupPower | null)[]): SystemPower {
  const rails = new Map<number, Rail>();
  let idleComplete = true;
  groups.forEach((group, index) => {
    if (!group) return;
    const rail = rails.get(group.voltage) ?? {
      voltage: group.voltage,
      groups: [],
      strings: [],
      pixels: 0,
      maxWatts: 0,
      designWatts: 0,
      designAmps: 0,
      idleWatts: 0,
      supply: { count: 1, watts: SUPPLY_SIZES[0] },
      feeds: 0,
    };
    rail.groups.push(index);
    for (const s of group.strings) {
      rail.strings.push({ watts: s.designAmps * group.voltage, count: s.count });
    }
    rail.pixels += group.pixels;
    rail.maxWatts += group.maxWatts;
    rail.designWatts += group.designWatts;
    rail.designAmps += group.designAmps;
    rail.feeds += group.totalFeeds;
    if (group.idleWatts != null) rail.idleWatts += group.idleWatts;
    else idleComplete = false;
    rails.set(group.voltage, rail);
  });

  const list = [...rails.values()].sort((a, b) => a.voltage - b.voltage);
  for (const rail of list) rail.supply = planSupply(rail.designWatts, rail.voltage);

  const maxWatts = list.reduce((sum, r) => sum + r.maxWatts, 0);
  return {
    rails: list,
    pixels: list.reduce((sum, r) => sum + r.pixels, 0),
    maxWatts,
    designWatts: list.reduce((sum, r) => sum + r.designWatts, 0),
    idleWatts: list.reduce((sum, r) => sum + r.idleWatts, 0),
    idleComplete,
    warning: powerWarning(maxWatts),
  };
}

// ---------------------------------------------------------------------------
// Refresh rate and network size

/**
 * Theoretical refresh ceiling for one string: each output shifts its pixels
 * out serially at the data rate, so fps = bitrate ÷ (bits per pixel × pixels
 * on the string). Strings on separate outputs update in parallel, so only the
 * longest string matters. Ignores the protocol's reset/latch gap, so real
 * rates run a little lower.
 */
export function maxFps(pixel: PixelOption, perString: number): number | null {
  if (!pixel.bitrateHz || !pixel.bitsPerPixel || perString <= 0) return null;
  return pixel.bitrateHz / (pixel.bitsPerPixel * perString);
}

/** Longest string that still reaches `fps` */
export function maxPixelsForFps(pixel: PixelOption, fps: number): number | null {
  if (!pixel.bitrateHz || !pixel.bitsPerPixel || fps <= 0) return null;
  return Math.floor(pixel.bitrateHz / (pixel.bitsPerPixel * fps));
}

/** DMX-style channels one pixel occupies over Art-Net / sACN */
export function channelsPerPixel(pixel: PixelOption): number {
  const bytes = pixel.channelBits != null && pixel.channelBits > 8 ? 2 : 1;
  return pixel.channels * bytes;
}

/** Universes needed when pixels never straddle a universe boundary */
export function universesFor(pixel: PixelOption, pixels: number): number {
  const perUniverse = Math.max(1, Math.floor(512 / channelsPerPixel(pixel)));
  return Math.ceil(pixels / perUniverse);
}
