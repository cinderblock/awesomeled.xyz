/**
 * Real parts for the power plan: the supply behind each rail, the fuses and
 * holders that protect the feeds, and the wire the feeds run in.
 *
 * The electrical module says what a design needs (watts per rail, amps per
 * feed). This one finds database entries that meet it. Each kind of part has
 * a `…Rows` function that judges and ranks every candidate, best first: the
 * designer takes the first row that fits when the builder hasn't chosen, and
 * the pickers show the same rows, so the automatic choice is always the top
 * of the list the builder sees.
 *
 * What "best" means, in order, is stated on each function. Nothing here is
 * hidden from the builder: a part the designer wouldn't choose can still be
 * chosen by hand, and the checks then say what is wrong with it.
 */

import {
  costOf,
  isCopper,
  isPlugIn,
  isRetired,
  type Cost,
  type FuseOption,
  type HolderOption,
  type SupplyOption,
  type WireOption,
} from './catalog';
import { OUTDOOR_IP, type Issue } from './compat';
import {
  copperOhmsPerMeter,
  FUSE_MARGIN,
  gaugeAmps,
  SUPPLY_LOAD_FACTOR,
  SUPPLY_MAX_AMPS,
  wholeStringSupplies,
  wireFor,
  type GroupPower,
  type Rail,
  type StringLoad,
  type WireRow,
} from './electrical';
import { formatNumber } from '../format-number';

function n(value: number, digits = 0): string {
  return formatNumber(value, { maximumFractionDigits: digits });
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, 'en', { numeric: true });
}

/** Cheapest first; parts with no recorded price after every priced one */
function byCost(a: Cost | null, b: Cost | null): number {
  return (a?.totalUSD ?? Infinity) - (b?.totalUSD ?? Infinity) || 0;
}

/** true before "not recorded" before false */
function known(value: boolean | null): number {
  return value === true ? 0 : value == null ? 1 : 2;
}

function sealed(ip: number | null): boolean {
  return ip != null && ip >= OUTDOOR_IP;
}

// ---------------------------------------------------------------------------
// What the feeds ask for

/** One distinct power feed of the design: what its fuse and wire have to handle */
export interface FeedNeed {
  voltage: number;
  /** Design current through the feed */
  amps: number;
  /** Fuse on the feed; null when the feed is beyond the fuses on offer */
  fuseAmps: number | null;
  /** How many feeds are like this one */
  count: number;
}

/** What the power plan asks of fuses, holders and wire, before any of them is chosen */
export interface PowerDemand {
  /** Highest rail voltage in the design; 0 when nothing is planned yet */
  maxVoltage: number;
  /** Largest design current through one feed */
  maxFeedAmps: number;
  /** Power feeds across the design */
  feeds: number;
  /** One-way length of a feed, in meters */
  wireMeters: number;
  outdoor: boolean;
}

export function feedNeeds(groups: (GroupPower | null)[]): FeedNeed[] {
  return groups.flatMap((g) =>
    (g?.strings ?? []).map((s) => ({
      voltage: g!.voltage,
      amps: s.feedAmps,
      fuseAmps: s.fuseAmps,
      count: s.feeds * s.count,
    }))
  );
}

export function powerDemand(
  groups: (GroupPower | null)[],
  wireMeters: number,
  outdoor: boolean
): PowerDemand {
  const feeds = feedNeeds(groups);
  return {
    maxVoltage: Math.max(0, ...feeds.map((f) => f.voltage)),
    maxFeedAmps: Math.max(0, ...feeds.map((f) => f.amps)),
    feeds: feeds.reduce((sum, f) => sum + f.count, 0),
    wireMeters,
    outdoor,
  };
}

// ---------------------------------------------------------------------------
// Supplies

/** A supply's output counts as the rail's when it is within this fraction of it */
const SUPPLY_VOLTAGE_MATCH = 0.02;

export function suppliesRail(supply: SupplyOption, voltage: number): boolean {
  return Math.abs(supply.voltage - voltage) <= voltage * SUPPLY_VOLTAGE_MATCH;
}

/** Units of a supply that keep a load at SUPPLY_LOAD_FACTOR of its rating or below */
export function supplyUnits(supply: SupplyOption, designWatts: number): number {
  return Math.max(1, Math.ceil(designWatts / SUPPLY_LOAD_FACTOR / supply.watts - 1e-9));
}

export interface SupplyRow {
  supply: SupplyOption;
  /** Units the rail needs */
  count: number;
  /** Price of those units */
  cost: Cost | null;
  /** Sealed for the install: always true indoors, IP65 or better outdoors */
  suitsSite: boolean;
  /** One unit can deliver more than SUPPLY_MAX_AMPS */
  overCurrent: boolean;
}

/**
 * Every supply at the rail's voltage, best first: still on sale, running on
 * both 120 V and 230 V mains (the design doesn't say which it has), sealed when
 * the install is outdoors, no more than SUPPLY_MAX_AMPS per unit, fewest
 * units, a plug-in adapter where one unit covers the load (no mains wiring),
 * then cheapest, then smallest.
 */
export function supplyRows(
  rail: Pick<Rail, 'voltage' | 'designWatts'>,
  supplies: SupplyOption[],
  outdoor: boolean
): SupplyRow[] {
  return supplies
    .filter((supply) => suppliesRail(supply, rail.voltage))
    .map((supply) => {
      const count = supplyUnits(supply, rail.designWatts);
      return {
        supply,
        count,
        cost: costOf(supply.price, count),
        suitsSite: !outdoor || sealed(supply.ip),
        overCurrent: supply.amps > SUPPLY_MAX_AMPS + 1e-9,
      };
    })
    .sort(
      (a, b) =>
        Number(isRetired(a.supply.status)) - Number(isRetired(b.supply.status)) ||
        Number(a.supply.mainsOnly != null) - Number(b.supply.mainsOnly != null) ||
        Number(b.suitsSite) - Number(a.suitsSite) ||
        Number(a.overCurrent) - Number(b.overCurrent) ||
        a.count - b.count ||
        (a.count === 1 ? Number(isPlugIn(b.supply)) - Number(isPlugIn(a.supply)) : 0) ||
        byCost(a.cost, b.cost) ||
        a.supply.watts - b.supply.watts ||
        byName(a.supply, b.supply)
    );
}

/** The supply behind one rail */
export interface RailSupply {
  voltage: number;
  /** Null when the database has no supply at this voltage */
  supply: SupplyOption | null;
  /** The builder chose it (the link carries it) */
  chosen: boolean;
  count: number;
  cost: Cost | null;
}

export function pickSupply(
  rail: Pick<Rail, 'voltage' | 'designWatts'>,
  supplies: SupplyOption[],
  chosen: SupplyOption | null,
  outdoor: boolean
): RailSupply {
  const rows = supplyRows(rail, supplies, outdoor);
  const row = (chosen && rows.find((r) => r.supply === chosen)) || rows[0];
  if (!row) return { voltage: rail.voltage, supply: null, chosen: false, count: 0, cost: null };
  return {
    voltage: rail.voltage,
    supply: row.supply,
    chosen: row.supply === chosen,
    count: row.count,
    cost: row.cost,
  };
}

// ---------------------------------------------------------------------------
// Fuses

/** Fuse sizes in the order the designer reaches for them: the common blade first */
const FUSE_TYPE_ORDER = [
  'ATO',
  'Mini',
  'Low-profile Mini',
  'Micro2',
  'Maxi',
  '5x20mm',
  '6.3x32mm',
  // Bolt-down: they start at 30 A, too much for most feeds
  'MIDI',
  'MRBF',
  'MEGA',
];

function fuseTypeRank(type: string): number {
  const rank = FUSE_TYPE_ORDER.indexOf(type);
  return rank < 0 ? FUSE_TYPE_ORDER.length : rank;
}

/** Rated for the voltage: null when the rating isn't recorded */
function ratedFor(maxVoltage: number | null, voltage: number): boolean | null {
  return maxVoltage == null ? null : maxVoltage >= voltage - 1e-9;
}

export interface FuseRow {
  fuse: FuseOption;
  /** Rated for the highest rail; null = its voltage rating isn't recorded */
  voltageOk: boolean | null;
  /** Comes in a rating big enough for the largest feed */
  covers: boolean;
  /** The database has a holder or block for this fuse size */
  hasHolder: boolean;
}

/**
 * Every fuse series, best first: still on sale, rated for the highest rail,
 * big enough for the largest feed, a holder for its size in the database,
 * the common blade size, then cheapest.
 */
export function fuseRows(
  demand: PowerDemand,
  fuses: FuseOption[],
  holders: HolderOption[]
): FuseRow[] {
  const needed = demand.maxFeedAmps * FUSE_MARGIN;
  const held = new Set(holders.map((h) => h.fuseType));
  return fuses
    .map((fuse) => ({
      fuse,
      voltageOk: ratedFor(fuse.maxVoltage, demand.maxVoltage),
      covers: fuse.ratings[fuse.ratings.length - 1] >= needed - 1e-9,
      hasHolder: held.has(fuse.fuseType),
    }))
    .sort(
      (a, b) =>
        Number(isRetired(a.fuse.status)) - Number(isRetired(b.fuse.status)) ||
        known(a.voltageOk) - known(b.voltageOk) ||
        Number(b.covers) - Number(a.covers) ||
        Number(b.hasHolder) - Number(a.hasHolder) ||
        fuseTypeRank(a.fuse.fuseType) - fuseTypeRank(b.fuse.fuseType) ||
        byCost(costOf(a.fuse.price, 1), costOf(b.fuse.price, 1)) ||
        byName(a.fuse, b.fuse)
    );
}

/** The series the designer chooses: the best one that is rated for the rail and covers the feeds */
export function pickFuse(
  demand: PowerDemand,
  fuses: FuseOption[],
  holders: HolderOption[]
): FuseOption | null {
  const best = fuseRows(demand, fuses, holders)[0];
  return best && best.voltageOk === true && best.covers ? best.fuse : null;
}

// ---------------------------------------------------------------------------
// Fuse holders and fuse blocks

/** What one rail asks of its fuse holders */
export interface RailFeeds {
  feeds: number;
  /** Design current of the whole rail */
  amps: number;
  /** Supplies behind the rail: each needs its own fuse block, since a block has one positive bus */
  supplies: number;
}

export interface HolderNeed {
  /** Size of the fuses in use; null when no series is chosen */
  fuseType: string | null;
  /** Largest fuse rating in use */
  largestFuse: number;
  maxVoltage: number;
  outdoor: boolean;
  rails: RailFeeds[];
}

/**
 * How many of a holder or block the design needs. A holder takes the fuses of
 * one feed each. A block feeds every circuit from one positive stud, so it
 * serves one supply, and its total rating caps how much of a rail it carries.
 */
export function holderUnits(holder: HolderOption, rails: RailFeeds[]): number {
  return rails.reduce((sum, rail) => {
    const byCircuits = Math.ceil(rail.feeds / holder.circuits);
    if (holder.kind !== 'block') return sum + byCircuits;
    const byCurrent =
      holder.maxTotalAmps != null ? Math.ceil(rail.amps / holder.maxTotalAmps - 1e-9) : 1;
    return sum + Math.max(byCircuits, byCurrent, rail.feeds > 0 ? rail.supplies : 0);
  }, 0);
}

export interface HolderRow {
  holder: HolderOption;
  units: number;
  cost: Cost | null;
  /** Takes the size of fuse in use; null when no fuse series is chosen */
  typeOk: boolean | null;
  /** One circuit is rated for the largest fuse; null = not recorded */
  ampsOk: boolean | null;
  /** Rated for the highest rail; null = not recorded */
  voltageOk: boolean | null;
  /** Sealed for the install: always true indoors, IP65 or better outdoors */
  suitsSite: boolean;
}

/**
 * Every holder and block, best first: still on sale, takes the fuses in use,
 * rated for the rail and for the largest fuse, sealed when the install is
 * outdoors, then cheapest for the whole design.
 */
export function holderRows(need: HolderNeed, holders: HolderOption[]): HolderRow[] {
  return holders
    .map((holder) => {
      const units = holderUnits(holder, need.rails);
      return {
        holder,
        units,
        cost: units > 0 ? costOf(holder.price, units) : null,
        typeOk: need.fuseType == null ? null : holder.fuseType === need.fuseType,
        ampsOk: holder.maxAmps == null ? null : holder.maxAmps >= need.largestFuse - 1e-9,
        voltageOk: ratedFor(holder.maxVoltage, need.maxVoltage),
        suitsSite: !need.outdoor || sealed(holder.ip),
      };
    })
    .sort(
      (a, b) =>
        Number(isRetired(a.holder.status)) - Number(isRetired(b.holder.status)) ||
        known(a.typeOk) - known(b.typeOk) ||
        known(a.voltageOk) - known(b.voltageOk) ||
        known(a.ampsOk) - known(b.ampsOk) ||
        Number(b.suitsSite) - Number(a.suitsSite) ||
        byCost(a.cost, b.cost) ||
        byName(a.holder, b.holder)
    );
}

/** The holder the designer chooses: the best one whose every rating is recorded and enough */
export function pickHolder(need: HolderNeed, holders: HolderOption[]): HolderRow | null {
  const best = holderRows(need, holders)[0];
  return best && best.typeOk === true && best.voltageOk === true && best.ampsOk === true
    ? best
    : null;
}

// ---------------------------------------------------------------------------
// Wire

/**
 * A database wire as the power plan sees it. Its resistance is the maker's
 * figure (copper at its gauge when none is recorded); its rating is the lower
 * of the maker's and the plan's own conservative figure for the gauge.
 * `amps` is Infinity when neither is known: see wireRated.
 */
export function wireRow(wire: WireOption): WireRow {
  const maker = wire.amps ?? Infinity;
  const gauge = isCopper(wire) ? (gaugeAmps(wire.awg) ?? Infinity) : Infinity;
  return {
    awg: wire.awg,
    ohmsPerMeter: wire.ohmsPerMeter ?? copperOhmsPerMeter(wire.awg),
    amps: Math.min(maker, gauge),
    wireId: wire.id,
  };
}

/** Some current rating is known for the wire */
export function wireRated(wire: WireOption): boolean {
  return Number.isFinite(wireRow(wire).amps);
}

export interface WirePurchase {
  /** Wire to buy, in meters: twice the run for single-conductor wire */
  meters: number;
  /** Spools that covers; null when the spool length isn't recorded */
  spools: number | null;
  cost: Cost | null;
}

/** What it takes to run `feedMeters` of feeds (one way, added up) in a wire */
export function wirePurchase(wire: WireOption, feedMeters: number): WirePurchase {
  const meters = feedMeters * (wire.conductors >= 2 ? 1 : 2);
  const spools =
    wire.spoolMeters != null && wire.spoolMeters > 0
      ? Math.max(1, Math.ceil(meters / wire.spoolMeters - 1e-9))
      : null;
  return { meters, spools, cost: spools != null ? costOf(wire.price, spools) : null };
}

/**
 * The wires the designer chooses from, thinnest first; null when the database
 * has none it can use.
 *
 * Only copper wire with a known rating that is still on sale, and outdoors
 * only wire rated for it when there is any. One wire per gauge: a
 * two-conductor cable before single wire (one cable per feed), then the
 * cheapest for all of the design's feeds. A gauge is then left out when a
 * heavier one costs no more, since the heavier wire does the same job with
 * less loss.
 */
export function wireTable(demand: PowerDemand, wires: WireOption[]): WireRow[] | null {
  let pool = wires.filter((w) => isCopper(w) && wireRated(w) && !isRetired(w.status));
  if (demand.outdoor && pool.some((w) => w.outdoor === true)) {
    pool = pool.filter((w) => w.outdoor === true);
  }
  const feedMeters = demand.feeds * demand.wireMeters;
  const cost = (w: WireOption) => wirePurchase(w, feedMeters).cost;

  const perGauge = new Map<number, WireOption>();
  const ranked = [...pool].sort(
    (a, b) =>
      Number(b.conductors >= 2) - Number(a.conductors >= 2) ||
      byCost(cost(a), cost(b)) ||
      byName(a, b)
  );
  for (const wire of ranked) if (!perGauge.has(wire.awg)) perGauge.set(wire.awg, wire);

  // Heaviest first: keep a gauge only when it is cheaper than every heavier one kept
  const kept: WireOption[] = [];
  let cheapest = Infinity;
  for (const wire of [...perGauge.values()].sort((a, b) => a.awg - b.awg)) {
    const total = cost(wire)?.totalUSD ?? Infinity;
    if (kept.length > 0 && !(total < cheapest)) continue;
    kept.push(wire);
    cheapest = Math.min(cheapest, total);
  }
  return kept.length > 0 ? kept.reverse().map(wireRow) : null;
}

export interface WirePickRow {
  wire: WireOption;
  /** Feeds it can carry within both limits, out of all of them */
  fits: number;
  /** The worst feed is over the wire's rating */
  overRated: boolean;
  /** Largest share of a rail any feed loses in it */
  dropFraction: number;
  /** Rated for outdoor use, when the install is outdoors (always true indoors) */
  suitsSite: boolean;
  /** Buying it for every feed of the design */
  purchase: WirePurchase;
}

/**
 * Every wire, judged as the one wire for all of the design's feeds, best
 * first: still on sale, copper, rated outdoors when needed, carries every
 * feed, a two-conductor cable before single wire, then cheapest, then
 * thinnest.
 */
export function wireRows(
  demand: PowerDemand,
  feeds: FeedNeed[],
  wires: WireOption[]
): WirePickRow[] {
  const total = feeds.reduce((sum, f) => sum + f.count, 0);
  return wires
    .map((wire) => {
      const table = [wireRow(wire)];
      const choices = feeds.map((f) => ({
        feed: f,
        choice: wireFor(f.amps, f.fuseAmps, f.voltage, demand.wireMeters, table),
      }));
      return {
        wire,
        fits: choices.reduce((sum, c) => sum + (c.choice.ok ? c.feed.count : 0), 0),
        overRated: choices.some((c) => !c.choice.ok && c.choice.limitedBy === 'ampacity'),
        dropFraction: Math.max(0, ...choices.map((c) => c.choice.dropFraction)),
        suitsSite: !demand.outdoor || wire.outdoor === true,
        purchase: wirePurchase(wire, total * demand.wireMeters),
      };
    })
    .sort(
      (a, b) =>
        Number(isRetired(a.wire.status)) - Number(isRetired(b.wire.status)) ||
        Number(isCopper(b.wire)) - Number(isCopper(a.wire)) ||
        Number(b.suitsSite) - Number(a.suitsSite) ||
        Number(b.fits === total) - Number(a.fits === total) ||
        Number(b.wire.conductors >= 2) - Number(a.wire.conductors >= 2) ||
        byCost(a.purchase.cost, b.purchase.cost) ||
        b.wire.awg - a.wire.awg ||
        byName(a.wire, b.wire)
    );
}

// ---------------------------------------------------------------------------
// The whole set

/** One database wire in use, with what to buy of it */
export interface WireUse {
  wire: WireOption;
  /** Feeds run in it */
  feeds: number;
  purchase: WirePurchase;
}

/** The real parts behind a design's power plan */
export interface PowerParts {
  demand: PowerDemand;
  /** One per rail, in rail order */
  supplies: RailSupply[];
  /** Supplies the link names that feed no rail of the design */
  unusedSupplies: SupplyOption[];
  /** The fuse series in use; null = the standard blade ratings, no part */
  fuse: FuseOption | null;
  fuseChosen: boolean;
  /** Fuse ratings in use and how many of each, smallest first */
  fuseUse: { rating: number; qty: number }[];
  holder: HolderOption | null;
  holderChosen: boolean;
  holderUnits: number;
  holderCost: Cost | null;
  /** What the holders have to handle, for the picker */
  holderNeed: HolderNeed;
  /** The one wire the builder chose for every feed; null = a wire per feed */
  wireChosen: WireOption | null;
  /** Database wires in use, thinnest first */
  wires: WireUse[];
  /** Feeds sized by gauge alone, where the database has no wire: thinnest first */
  bareWire: { awg: number; feeds: number }[];
}

/** Fuse ratings and wires for the plan to size feeds with, from the parts chosen so far */
export interface PlanParts {
  fuse: FuseOption | null;
  fuseChosen: boolean;
  wireChosen: WireOption | null;
  /** Undefined = the plan's own standard ratings */
  fuseSizes?: number[];
  /** Undefined = the plan's own copper gauges */
  wires?: WireRow[];
}

export interface PowerCatalog {
  supplies: SupplyOption[];
  fuses: FuseOption[];
  holders: HolderOption[];
  wires: WireOption[];
}

/**
 * Step one, before the feeds are sized: the fuse series and the wires to size
 * them with. `demand` comes from a first plan with the standard ratings: how
 * many feeds there are and what each carries doesn't depend on these parts.
 */
export function planParts(
  demand: PowerDemand,
  catalog: PowerCatalog,
  chosen: { fuse: FuseOption | null; wire: WireOption | null }
): PlanParts {
  const fuse =
    chosen.fuse ?? (demand.feeds > 0 ? pickFuse(demand, catalog.fuses, catalog.holders) : null);
  const wires = chosen.wire
    ? [wireRow(chosen.wire)]
    : demand.feeds > 0
      ? (wireTable(demand, catalog.wires) ?? undefined)
      : undefined;
  return {
    fuse,
    fuseChosen: chosen.fuse != null,
    wireChosen: chosen.wire,
    fuseSizes: fuse?.ratings,
    wires,
  };
}

/**
 * Step two, once the feeds are sized: supplies for the rails, holders for the
 * fuses, and what to buy of each wire.
 */
export function choosePowerParts(input: {
  demand: PowerDemand;
  plan: PlanParts;
  groups: (GroupPower | null)[];
  rails: Rail[];
  catalog: PowerCatalog;
  catalogIndex: { wires: Map<string, WireOption> };
  chosen: { supplies: SupplyOption[]; holder: HolderOption | null };
}): PowerParts {
  const { demand, plan, groups, rails, catalog, chosen } = input;

  // Supplies: the first chosen one at a rail's voltage is that rail's
  const taken = new Set<SupplyOption>();
  const supplies = rails.map((rail) => {
    const mine = chosen.supplies.find((s) => suppliesRail(s, rail.voltage)) ?? null;
    if (mine) taken.add(mine);
    return pickSupply(rail, catalog.supplies, mine, demand.outdoor);
  });

  // Fuses and wire in use, from the sized feeds
  const fuseQty = new Map<number, number>();
  const wireFeeds = new Map<string, number>();
  const bareFeeds = new Map<number, number>();
  for (const group of groups) {
    for (const s of group?.strings ?? []) {
      const feeds = s.feeds * s.count;
      if (s.fuseAmps != null) fuseQty.set(s.fuseAmps, (fuseQty.get(s.fuseAmps) ?? 0) + feeds);
      if (s.wire.wireId) wireFeeds.set(s.wire.wireId, (wireFeeds.get(s.wire.wireId) ?? 0) + feeds);
      else bareFeeds.set(s.wire.awg, (bareFeeds.get(s.wire.awg) ?? 0) + feeds);
    }
  }
  const fuseUse = [...fuseQty]
    .sort((a, b) => a[0] - b[0])
    .map(([rating, qty]) => ({ rating, qty }));

  const holderNeed: HolderNeed = {
    fuseType: plan.fuse?.fuseType ?? null,
    largestFuse: Math.max(0, ...fuseUse.map((f) => f.rating)),
    maxVoltage: demand.maxVoltage,
    outdoor: demand.outdoor,
    rails: rails.map((rail, i) => ({
      feeds: rail.feeds,
      amps: rail.designAmps,
      supplies: supplies[i].supply ? supplies[i].count : rail.supply.count,
    })),
  };
  const holderRow = chosen.holder
    ? (holderRows(holderNeed, [chosen.holder])[0] ?? null)
    : demand.feeds > 0 && plan.fuse
      ? pickHolder(holderNeed, catalog.holders)
      : null;

  const wires = [...wireFeeds]
    .map(([id, feeds]) => ({ wire: input.catalogIndex.wires.get(id), feeds }))
    .filter((use): use is { wire: WireOption; feeds: number } => use.wire != null)
    .map(({ wire, feeds }) => ({
      wire,
      feeds,
      purchase: wirePurchase(wire, feeds * demand.wireMeters),
    }))
    .sort((a, b) => b.wire.awg - a.wire.awg);

  return {
    demand,
    supplies,
    unusedSupplies: chosen.supplies.filter((s) => !taken.has(s)),
    fuse: plan.fuse,
    fuseChosen: plan.fuseChosen,
    fuseUse,
    holder: holderRow?.holder ?? null,
    holderChosen: chosen.holder != null,
    holderUnits: holderRow?.units ?? 0,
    holderCost: holderRow?.cost ?? null,
    holderNeed,
    wireChosen: plan.wireChosen,
    wires,
    bareWire: [...bareFeeds].sort((a, b) => b[0] - a[0]).map(([awg, feeds]) => ({ awg, feeds })),
  };
}

// ---------------------------------------------------------------------------
// Checks

/** How to share a rail between supplies, which depends on whether whole strings fit them */
function splitAdvice(strings: StringLoad[], supplies: number, supplyWatts: number): string {
  const never =
    'Never connect the positive (+) outputs of two supplies together, but do connect all the grounds (−) together.';
  const whole = wholeStringSupplies(strings, supplyWatts);
  if (whole != null && whole <= supplies) return `Give each supply its own strings. ${never}`;
  const why =
    whole != null
      ? `Whole strings don't divide evenly between these supplies. Either use ${whole}, so that each string stays on one supply, or split strings between them.`
      : 'A string here needs more than one supply.';
  return `${why} Wherever a string changes supply, cut its positive (+) line between the last feed from one supply and the first feed from the next, insulate the cut ends, and leave ground (−) and data unbroken. ${never}`;
}

/** What there is to say about the chosen power parts. System-wide: none belongs to one group. */
export function powerPartIssues(
  parts: PowerParts,
  rails: Rail[],
  feeds: FeedNeed[],
  catalog: PowerCatalog
): Issue[] {
  const issues: Issue[] = [];
  const { demand } = parts;
  const volts = (v: number) => `${n(v, 1)} V`;
  const retired = (slot: Issue['slot'], part: { name: string; status?: string }, rail?: number) => {
    if (!isRetired(part.status)) return;
    issues.push({
      severity: 'warning',
      code: 'retired',
      slot,
      rail,
      message: `${part.name} is discontinued and may be hard to buy.`,
    });
  };

  // Supplies
  parts.supplies.forEach((pick, i) => {
    const rail = rails[i];
    const supply = pick.supply;
    if (!supply) {
      if (catalog.supplies.length > 0) {
        issues.push({
          severity: 'info',
          code: 'supply-none',
          slot: 'supply',
          rail: rail.voltage,
          message: `The database has no ${volts(rail.voltage)} supply, so the parts list names a rating instead.`,
        });
      }
      if (rail.supply.count > 1) {
        issues.push({
          severity: 'info',
          code: 'supply-split',
          slot: 'supply',
          rail: rail.voltage,
          message: `The ${volts(rail.voltage)} rail is split across ${rail.supply.count} supplies of ${n(rail.supply.watts)} W.`,
          fix: splitAdvice(rail.strings, rail.supply.count, rail.supply.watts),
        });
      }
      return;
    }
    if (pick.count > 1) {
      issues.push({
        severity: 'info',
        code: 'supply-split',
        slot: 'supply',
        rail: rail.voltage,
        message: `The ${volts(rail.voltage)} rail needs ${pick.count} × ${supply.name} (${n(supply.watts)} W each).`,
        fix: splitAdvice(rail.strings, pick.count, supply.watts),
      });
    }
    if (supply.amps > SUPPLY_MAX_AMPS + 1e-9) {
      issues.push({
        severity: 'warning',
        code: 'supply-current',
        slot: 'supply',
        rail: rail.voltage,
        message: `${supply.name} can deliver ${n(supply.amps, 1)} A into a short between the supply and the fuses.`,
        fix: `Keep the wiring from the supply to the fuses short and heavy, or split the rail across supplies of ${SUPPLY_MAX_AMPS} A or less.`,
      });
    }
    if (supply.mainsOnly != null) {
      issues.push({
        // On 230 V a 120 V supply is damaged; on 120 V a 230 V one doesn't start
        severity: supply.mainsOnly === 120 ? 'warning' : 'info',
        code: 'supply-mains',
        slot: 'supply',
        rail: rail.voltage,
        message: `${supply.name} takes ${volts(supply.mainsOnly)} AC input only.`,
        fix: `Do not use it on ${supply.mainsOnly === 120 ? '220–240' : '100–127'} V outlets: choose another supply there.`,
      });
    }
    if (supply.watts230 != null) {
      issues.push({
        severity: 'info',
        code: 'supply-mains',
        slot: 'supply',
        rail: rail.voltage,
        message: `${supply.name} outputs ${n(supply.watts)} W on 120 V AC and ${n(supply.watts230)} W on 230 V AC. The designer uses the ${n(supply.watts)} W rating.`,
      });
    }
    if (demand.outdoor && !sealed(supply.ip)) {
      issues.push({
        severity: 'info',
        code: 'supply-enclosure',
        slot: 'supply',
        rail: rail.voltage,
        message: supply.ipText
          ? `${supply.name} is rated ${supply.ipText}, short of IP${OUTDOOR_IP} for outdoor use.`
          : `${supply.name} isn't sealed.`,
        fix: 'Mount it in a rated enclosure outdoors, with room to shed its heat.',
      });
    }
    retired('supply', supply, rail.voltage);
  });
  for (const supply of parts.unusedSupplies) {
    const rail = rails.find((r) => suppliesRail(supply, r.voltage));
    issues.push({
      severity: 'warning',
      code: 'supply-unused',
      slot: 'supply',
      message: rail
        ? `${supply.name} isn't used: the ${volts(rail.voltage)} rail already has a chosen supply.`
        : `${supply.name} is a ${volts(supply.voltage)} supply, and nothing in this design runs at ${volts(supply.voltage)}.`,
      fix: 'Remove it from the design.',
    });
  }

  if (demand.feeds === 0) return issues;

  // Fuses
  const fuse = parts.fuse;
  if (fuse) {
    if (fuse.maxVoltage != null && fuse.maxVoltage < demand.maxVoltage - 1e-9) {
      issues.push({
        severity: 'error',
        code: 'fuse-voltage',
        slot: 'fuse',
        message: `${fuse.name} is rated ${volts(fuse.maxVoltage)} DC, below the ${volts(demand.maxVoltage)} rail.`,
        fix: `Above its DC voltage rating, a fuse can keep arcing instead of breaking a short. Choose a series rated for at least ${volts(demand.maxVoltage)} DC.`,
      });
    } else if (fuse.maxVoltage == null) {
      issues.push({
        severity: 'info',
        code: 'fuse-voltage-unknown',
        slot: 'fuse',
        message: `No voltage rating is recorded for ${fuse.name}.`,
        fix: `Check that it is rated for at least ${volts(demand.maxVoltage)} DC.`,
      });
    }
    const beyond = feeds.filter((f) => f.fuseAmps == null);
    if (beyond.length > 0) {
      const worst = Math.max(...beyond.map((f) => f.amps));
      issues.push({
        severity: 'warning',
        code: 'fuse-range',
        slot: 'fuse',
        message: `${fuse.name} goes up to ${n(fuse.ratings[fuse.ratings.length - 1], 1)} A; a ${n(worst, 1)} A feed needs a ${n(worst * FUSE_MARGIN, 1)} A fuse or larger.`,
        fix: 'Lower the max current per feed, or choose a larger fuse series.',
      });
    }
    retired('fuse', fuse);
  } else if (catalog.fuses.length > 0) {
    issues.push({
      severity: 'info',
      code: 'fuse-none',
      slot: 'fuse',
      message: `No fuse series in the database is rated for the ${volts(demand.maxVoltage)} rail and large enough for a ${n(demand.maxFeedAmps, 1)} A feed, so the parts list names the ratings instead.`,
      fix: `Buy fuses rated for at least ${volts(demand.maxVoltage)} DC.`,
    });
  }

  // Holders
  const holder = parts.holder;
  if (holder) {
    const need = parts.holderNeed;
    if (fuse && holder.fuseType !== fuse.fuseType) {
      issues.push({
        severity: 'error',
        code: 'holder-type',
        slot: 'holder',
        message: `${holder.name} takes ${holder.fuseType} fuses; ${fuse.name} is ${fuse.fuseType}.`,
        fix: 'Choose a holder for that fuse type, or a fuse series that fits it.',
      });
    }
    if (holder.maxVoltage != null && holder.maxVoltage < need.maxVoltage - 1e-9) {
      issues.push({
        severity: 'error',
        code: 'holder-voltage',
        slot: 'holder',
        message: `${holder.name} is rated ${volts(holder.maxVoltage)}, below the ${volts(need.maxVoltage)} rail.`,
        fix: `Choose a holder rated for at least ${volts(need.maxVoltage)} DC.`,
      });
    }
    if (holder.maxAmps != null && holder.maxAmps < need.largestFuse - 1e-9) {
      issues.push({
        severity: 'warning',
        code: 'holder-current',
        slot: 'holder',
        message: `${holder.name} is rated for fuses up to ${n(holder.maxAmps, 1)} A; this design uses ${n(need.largestFuse, 1)} A fuses.`,
        fix: 'Choose a holder with a higher current rating, or lower the max current per feed.',
      });
    }
    if (demand.outdoor && !sealed(holder.ip)) {
      issues.push({
        severity: 'info',
        code: 'holder-enclosure',
        slot: 'holder',
        message: holder.ipText
          ? `${holder.name} is rated ${holder.ipText}, short of IP${OUTDOOR_IP} for outdoor use.`
          : `${holder.name} isn't sealed.`,
        fix: 'Keep it inside a rated enclosure outdoors.',
      });
    }
    retired('holder', holder);
  } else if (fuse && catalog.holders.length > 0) {
    issues.push({
      severity: 'info',
      code: 'holder-none',
      slot: 'holder',
      message: `The database has no holder for ${fuse.fuseType} fuses that is rated for this design, so the parts list names one by type instead.`,
    });
  }

  // Wire
  const chosenWire = parts.wireChosen;
  if (chosenWire) {
    const row = wireRow(chosenWire);
    const over = feeds
      .map((f) => Math.max(f.amps, f.fuseAmps ?? f.amps))
      .filter((amps) => amps > row.amps + 1e-9);
    if (over.length > 0) {
      issues.push({
        severity: 'warning',
        code: 'wire-ampacity',
        slot: 'wire',
        message: `${chosenWire.name} is limited to ${n(row.amps, 1)} A here, below the ${n(Math.max(...over), 1)} A it must be able to carry.`,
        fix: 'Rate the wire for at least its fuse, so the fuse blows before the wire overheats. Choose a heavier wire, or lower the max current per feed.',
      });
    }
    if (!wireRated(chosenWire)) {
      issues.push({
        severity: 'info',
        code: 'wire-unrated',
        slot: 'wire',
        message: `No current rating is recorded for ${chosenWire.name}.`,
        fix: `Check that it can carry ${n(Math.max(...feeds.map((f) => Math.max(f.amps, f.fuseAmps ?? f.amps))), 1)} A.`,
      });
    }
  }
  for (const { wire } of parts.wires) {
    if (!isCopper(wire)) {
      issues.push({
        severity: 'warning',
        code: 'wire-material',
        slot: 'wire',
        message: `${wire.name} is ${wire.material}, which carries less current and loses more voltage than copper at the same gauge.`,
        fix: 'Size it by its own rating, never by a copper wire table.',
      });
    }
    if (demand.outdoor && wire.outdoor !== true) {
      issues.push({
        severity: 'info',
        code: 'wire-outdoor',
        slot: 'wire',
        message: `${wire.name} isn't recorded as rated for outdoor use.`,
        fix: 'Choose a wire rated for sunlight and wet locations. Outdoor conduit can hold water, so wire inside it needs the wet rating too.',
      });
    }
    retired('wire', wire);
  }

  return issues;
}
