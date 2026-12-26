/**
 * Bill of materials for a design.
 *
 * Two sections:
 *   parts   things that are entries in the database, priced where the database
 *           records a price: the supplies, fuses, holders and feed wire of the
 *           power plan among them
 *   extras  power parts the database has no entry for (a supply at an unusual
 *           voltage, a fuse rated for a 48 V rail) — sized by the power plan,
 *           never priced
 *
 * Prices are whatever the database recorded, converted to USD for the total.
 * A total is only as complete as the priced lines, so the BOM always reports
 * how many lines it could price.
 */

import { formatPriceText } from '../currency';
import { BYTE_ORDER_MARK } from '../export';
import {
  costOf,
  type CatalogIndex,
  type ControllerOption,
  type PixelOption,
  type PriceInfo,
  type SourceOption,
} from './catalog';
import type { ControllerUse, GroupAnalysis } from './analysis';
import { describeLayout, type Design } from './design';
import { SUPPLY_LOAD_FACTOR, type SystemPower } from './electrical';
import type { PowerParts } from './power';

export type BomSection = 'parts' | 'extras';

export interface BomLine {
  key: string;
  section: BomSection;
  /** "Pixels", "Controller", "Power supply" … */
  category: string;
  name: string;
  /** Entry page, for database parts */
  path?: string;
  /** Where the quantity comes from */
  detail?: string;
  qty: number;
  /** Unit of the quantity when it isn't pieces ("pairs", "runs", "spools") */
  unit?: string;
  /** Low end when the price is a published range */
  unitUSD: number | null;
  totalUSD: number | null;
  /** High end of a published range ("$3–8" each) */
  unitMaxUSD?: number | null;
  totalMaxUSD?: number | null;
  /** A starting price ("$330+") */
  from?: boolean;
  /** Price as published when it isn't a plain USD figure ("€120", "Free - $399") */
  priceText?: string;
  /** What the price is for, and its caveats */
  priceNote?: string;
}

export interface Bom {
  lines: BomLine[];
  /** Sum of the lines that have a price (the low end of any ranges) */
  totalUSD: number;
  /** The same sum with every range at its high end; equals totalUSD without ranges */
  totalMaxUSD: number;
  /** Some line is a starting price, so the real total may be higher still */
  open: boolean;
  /** Database parts with / without a usable price */
  priced: number;
  unpriced: number;
}

export interface BomInput {
  design: Design;
  groups: GroupAnalysis[];
  controllers: ControllerUse[];
  power: SystemPower;
  powerParts: PowerParts;
  source: SourceOption | null;
  catalog: CatalogIndex;
}

function n(value: number, digits = 0): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function priced(price: PriceInfo, qty: number) {
  const cost = costOf(price, qty);
  return {
    tier: cost?.tier ?? null,
    unitUSD: cost?.unitUSD ?? null,
    unitMaxUSD: cost?.unitMaxUSD ?? null,
    totalUSD: cost?.totalUSD ?? null,
    totalMaxUSD: cost?.totalMaxUSD ?? null,
    from: cost?.from ?? false,
    // Show the published figure next to the USD conversion for other currencies
    priceText: price.currency && price.currency !== 'USD' ? (price.text ?? undefined) : undefined,
  };
}

/** The money fields of a parts-list line */
function money(p: ReturnType<typeof priced>) {
  return {
    unitUSD: p.unitUSD,
    unitMaxUSD: p.unitMaxUSD,
    totalUSD: p.totalUSD,
    totalMaxUSD: p.totalMaxUSD,
    from: p.from,
    priceText: p.priceText,
  };
}

/**
 * What `units` of a controller cost. Controllers sold by licence size are
 * priced at the cheapest tier that covers the pixels each unit drives.
 */
export function controllerPrice(
  controller: ControllerOption,
  units: number,
  pixelsPerUnit: number
) {
  if (controller.licenseTiers.length === 0) {
    const p = priced(controller.price, units);
    return { ...p, priceNote: controller.price.versionNote };
  }
  // Sold by licence size: the cheapest tier that covers the pixels per unit
  const tiers = controller.licenseTiers;
  const fits = tiers.find((t) => t.pixels == null || t.pixels >= pixelsPerUnit);
  const tier = fits ?? tiers[tiers.length - 1];
  return {
    tier: null,
    unitUSD: tier.usd,
    unitMaxUSD: null,
    totalUSD: tier.usd * units,
    totalMaxUSD: null,
    from: false,
    priceText: undefined,
    priceNote: fits
      ? `“${tier.name}” tier`
      : `largest tier (“${tier.name}”) doesn't cover ${n(pixelsPerUnit)} pixels per unit`,
  };
}

export function buildBom(input: BomInput): Bom {
  const { groups, controllers, power, powerParts, source, catalog, design } = input;
  const lines: BomLine[] = [];

  // Pixels: the same part in several groups is one purchase
  const pixelLines = new Map<
    string,
    { pixel: PixelOption; voltage: number; qty: number; where: string[] }
  >();
  for (const g of groups) {
    if (!g.pixel) continue;
    const key = `pixel:${g.pixel.id}@${g.voltage}`;
    const line = pixelLines.get(key) ?? { pixel: g.pixel, voltage: g.voltage, qty: 0, where: [] };
    line.qty += g.pixels;
    line.where.push(
      groups.length > 1 ? `${g.label}: ${describeLayout(g.layout)}` : describeLayout(g.layout)
    );
    pixelLines.set(key, line);
  }
  for (const [key, { pixel, voltage, qty: pixelCount, where }] of pixelLines) {
    // A multi-pixel driver chip is bought once per few pixels
    const qty = Math.ceil(pixelCount / pixel.pixelsPerPart);
    if (pixel.pixelsPerPart > 1) {
      where.push(`one chip per ${n(pixel.pixelsPerPart)} pixels (${n(pixelCount)} pixels)`);
    }
    const p = priced(pixel.price, qty);
    const what = pixel.kind === 'ic' ? 'chip' : 'LED';
    lines.push({
      key,
      section: 'parts',
      category: pixel.kind === 'ic' ? 'Pixels (driver IC)' : 'Pixels',
      name: pixel.voltageChoices.length > 1 ? `${pixel.name}, ${n(voltage, 1)} V` : pixel.name,
      path: pixel.path,
      detail: where.join('; '),
      qty,
      ...money(p),
      priceNote: p.tier
        ? `${pixel.price.vendor ?? 'Distributor'} price for the bare ${what}${p.tier.qty > 1 ? ` at ${n(p.tier.qty)}+` : ''}; strips, strings, and modules cost more`
        : undefined,
    });
  }

  // Controllers, and the host boards some of them sit on
  for (const use of controllers) {
    const c = use.controller;
    const p = controllerPrice(c, use.units, Math.ceil(use.pixels / use.units));
    const capacity =
      c.outputs != null
        ? `${n(use.strings)} of ${n(c.outputs * use.units)} outputs used`
        : `${n(use.strings)} outputs needed`;
    lines.push({
      key: `controller:${c.id}`,
      section: 'parts',
      category:
        c.kind === 'board'
          ? 'Controller (dev board)'
          : c.kind === 'adapter'
            ? 'Controller (adapter)'
            : 'Controller',
      name: c.name,
      path: c.path,
      detail:
        use.groups.length > 1
          ? `${capacity}, shared by ${use.groups.map((i) => groups[i].label).join(', ')}`
          : capacity,
      qty: use.units,
      ...money(p),
      priceNote: p.priceNote,
    });

    if (c.requiresHost || use.host) {
      const host = use.host;
      const hp = host ? priced(host.price, use.units) : null;
      // The other boards it fits, for whoever reads the list away from the designer
      const rest = use.hosts.filter((h) => h !== host);
      const others = rest.slice(0, 3).map((h) => h.name);
      const more = rest.length - others.length;
      const otherList = `${others.join(', ')}${more > 0 ? `, and ${more} more` : ''}`;
      const unlisted = host != null && use.hosts.length > 0 && !use.hosts.includes(host);
      lines.push({
        key: `host:${c.id}`,
        section: 'parts',
        category: 'Host board',
        name: host?.name ?? c.requiresHost ?? 'Host board',
        path: host?.path,
        detail: unlisted
          ? `not listed for ${c.name}, which fits ${otherList}`
          : others.length > 0
            ? `${c.name} plugs into it; also fits ${otherList}`
            : `${c.name} plugs into it`,
        qty: use.units,
        ...(hp ? money(hp) : { unitUSD: null, totalUSD: null }),
        priceNote: host?.price.versionNote,
      });
    }
  }

  // Level shifters and connectors: merge the same part across groups
  const shifters = new Map<string, { qty: number; lines: number }>();
  const connectors = new Map<string, number>();
  for (const g of groups) {
    if (g.shifter && g.shifterFit) {
      const cur = shifters.get(g.shifter.id) ?? { qty: 0, lines: 0 };
      cur.qty += g.shifterFit.qty;
      cur.lines += g.dataLines;
      shifters.set(g.shifter.id, cur);
    }
    if (g.connector) {
      connectors.set(g.connector.id, (connectors.get(g.connector.id) ?? 0) + g.layout.strings);
    }
  }
  for (const [id, { qty, lines: dataLines }] of shifters) {
    const shifter = catalog.shifters.get(id);
    if (!shifter) continue;
    const p = priced(shifter.price, qty);
    lines.push({
      key: `shifter:${id}`,
      section: 'parts',
      category: 'Level shifter',
      name: shifter.name,
      path: shifter.path,
      detail: shifter.channels
        ? `${n(dataLines)} data line${dataLines === 1 ? '' : 's'}, ${shifter.channels} per part`
        : `${n(dataLines)} data line${dataLines === 1 ? '' : 's'}`,
      qty,
      ...money(p),
      priceNote:
        p.tier && shifter.price.vendor
          ? `${shifter.price.vendor} price${p.tier.qty > 1 ? ` at ${n(p.tier.qty)}+` : ''}`
          : undefined,
    });
  }
  for (const [id, qty] of connectors) {
    const connector = catalog.connectors.get(id);
    if (!connector) continue;
    const p = priced(connector.price, qty);
    lines.push({
      key: `connector:${id}`,
      section: 'parts',
      category: 'Connector',
      name: connector.name,
      path: connector.path,
      detail: 'one mating pair per string',
      qty,
      unit: 'pairs',
      ...money(p),
    });
  }

  if (source) {
    const p = priced(source.price, 1);
    lines.push({
      key: `source:${source.id}`,
      section: 'parts',
      category: 'Pattern software',
      name: source.name,
      path: source.path,
      qty: 1,
      ...money(p),
      // A price that isn't a figure ("Free 1 universe") is shown as written
      priceText: p.priceText ?? (p.unitUSD == null ? (source.priceText ?? undefined) : undefined),
    });
  }

  // The power plan's parts. Each is a database entry where there is one that
  // fits, and otherwise a line that says what to look for.
  const vendorNote = (p: ReturnType<typeof priced>, vendor: string | undefined, what = '') =>
    p.tier && vendor
      ? `${vendor} price${what}${p.tier.qty > 1 ? ` at ${n(p.tier.qty)}+` : ''}`
      : undefined;

  power.rails.forEach((rail, i) => {
    const pick = powerParts.supplies[i];
    const load = `${n(rail.designWatts)} W load at ${n(design.brightness)}% brightness, kept under ${n(SUPPLY_LOAD_FACTOR * 100)}% of the rating`;
    if (!pick.supply) {
      lines.push({
        key: `supply:${rail.voltage}`,
        section: 'extras',
        category: 'Power supply',
        name: `${n(rail.voltage, 1)} V DC supply, ${n(rail.supply.watts)} W or more`,
        detail: load,
        qty: rail.supply.count,
        unitUSD: null,
        totalUSD: null,
      });
      return;
    }
    const p = priced(pick.supply.price, pick.count);
    lines.push({
      key: `supply:${pick.supply.id}`,
      section: 'parts',
      category: 'Power supply',
      name: pick.supply.name,
      path: pick.supply.path,
      detail: `${n(pick.supply.watts)} W each; ${load}`,
      qty: pick.count,
      ...money(p),
      priceNote: vendorNote(p, pick.supply.price.vendor),
    });
  });

  const { fuse, holder } = powerParts;
  const fuseCount = powerParts.fuseUse.reduce((sum, f) => sum + f.qty, 0);
  for (const { rating, qty } of powerParts.fuseUse) {
    if (!fuse) {
      lines.push({
        key: `fuse:${rating}`,
        section: 'extras',
        category: 'Fuse',
        name: `${n(rating, 1)} A fuse${holder ? '' : ' and holder'}, rated for at least ${n(powerParts.demand.maxVoltage, 1)} V DC`,
        detail: 'one per power feed, at the supply end',
        qty,
        unitUSD: null,
        totalUSD: null,
      });
      continue;
    }
    const p = priced(fuse.price, qty);
    lines.push({
      key: `fuse:${fuse.id}:${rating}`,
      section: 'parts',
      category: 'Fuse',
      name: `${fuse.name}, ${n(rating, 1)} A`,
      path: fuse.path,
      detail: 'one per power feed, at the supply end',
      qty,
      ...money(p),
      priceNote: vendorNote(p, fuse.price.vendor, ' for one rating of the series'),
    });
  }
  if (holder && powerParts.holderUnits > 0) {
    const p = priced(holder.price, powerParts.holderUnits);
    lines.push({
      key: `holder:${holder.id}`,
      section: 'parts',
      category: holder.kind === 'block' ? 'Fuse block' : 'Fuse holder',
      name: holder.name,
      path: holder.path,
      detail:
        holder.kind === 'block'
          ? `${n(holder.circuits)} circuits each, for ${n(fuseCount)} power feeds; never share a block between supplies`
          : 'one per power feed',
      qty: powerParts.holderUnits,
      ...money(p),
      priceNote: vendorNote(p, holder.price.vendor),
    });
  } else if (fuse && fuseCount > 0) {
    lines.push({
      key: `holder:${fuse.fuseType}`,
      section: 'extras',
      category: 'Fuse holder',
      name: `Holder or fuse block for ${fuse.fuseType} fuses, rated for at least ${n(powerParts.demand.maxVoltage, 1)} V DC and ${n(powerParts.holderNeed.largestFuse, 1)} A per circuit`,
      detail: 'one circuit per power feed',
      qty: fuseCount,
      unit: 'circuits',
      unitUSD: null,
      totalUSD: null,
    });
  }

  for (const { wire, feeds, purchase } of powerParts.wires) {
    const run = `${n(design.wireMeters, 1)} m per feed, ${n(feeds)} ${feeds === 1 ? 'feed' : 'feeds'}`;
    const p = purchase.spools != null ? priced(wire.price, purchase.spools) : null;
    lines.push({
      key: `wire:${wire.id}`,
      section: 'parts',
      category: 'Feed wire',
      name: wire.name,
      path: wire.path,
      detail:
        `${run}: ${n(purchase.meters, 1)} m` +
        (wire.conductors >= 2 ? '' : ' (single wire, out and back)') +
        (wire.spoolMeters != null ? `, sold by the ${n(wire.spoolMeters, 1)} m spool` : ''),
      // No spool length on record: list the metres to buy
      qty: purchase.spools ?? Math.ceil(purchase.meters),
      unit: purchase.spools == null ? 'm' : purchase.spools === 1 ? 'spool' : 'spools',
      ...(p ? money(p) : { unitUSD: null, totalUSD: null }),
      priceNote: p ? vendorNote(p, wire.price.vendor, ' per spool') : undefined,
    });
  }
  for (const { awg, feeds } of powerParts.bareWire) {
    lines.push({
      key: `wire:${awg}`,
      section: 'extras',
      category: 'Feed wire',
      name: `${awg} AWG two-conductor copper wire`,
      detail: `${n(design.wireMeters, 1)} m per feed, about ${n(feeds * design.wireMeters)} m in all`,
      qty: feeds,
      unit: 'runs',
      unitUSD: null,
      totalUSD: null,
    });
  }

  const parts = lines.filter((l) => l.section === 'parts');
  return {
    lines,
    totalUSD: lines.reduce((sum, l) => sum + (l.totalUSD ?? 0), 0),
    totalMaxUSD: lines.reduce((sum, l) => sum + (l.totalMaxUSD ?? l.totalUSD ?? 0), 0),
    open: lines.some((l) => l.from === true && l.totalUSD != null),
    priced: parts.filter((l) => l.totalUSD != null).length,
    unpriced: parts.filter((l) => l.totalUSD == null).length,
  };
}

// ---------------------------------------------------------------------------
// Export formats

export function formatUSD(value: number, cents = true): string {
  return formatPriceText({ amount: value, currency: 'USD' }, cents);
}

/** "$139.00–$232.00", "$330.00+", "Free": a figure, a published range or a starting price */
function usdRange(low: number, high?: number | null, from = false, cents = true): string {
  const one = (value: number) => (value === 0 ? 'Free' : formatUSD(value, cents));
  if (high != null && high > low) return `${one(low)}–${one(high)}`;
  return from && low > 0 ? `${one(low)}+` : one(low);
}

function unitCell(line: BomLine): string {
  if (line.unitUSD != null) {
    const usd = usdRange(line.unitUSD, line.unitMaxUSD, line.from, false);
    return line.priceText ? `${line.priceText} (≈ ${usd})` : usd;
  }
  return line.priceText ?? '—';
}

function totalCell(line: BomLine): string {
  if (line.totalUSD == null) return '—';
  return usdRange(line.totalUSD, line.totalMaxUSD, line.from);
}

function qtyCell(line: BomLine): string {
  return line.unit ? `${n(line.qty)} ${line.unit}` : n(line.qty);
}

export function bomSummary(bom: Bom): string {
  if (bom.priced === 0) return 'No prices recorded for these parts';
  const total = usdRange(bom.totalUSD, bom.totalMaxUSD, bom.open);
  return bom.unpriced === 0
    ? `${total} for all ${bom.priced} parts`
    : `${total} for ${bom.priced} of ${bom.priced + bom.unpriced} parts (${bom.unpriced} ${bom.unpriced === 1 ? 'has' : 'have'} no recorded price)`;
}

export interface BomExportOptions {
  title: string;
  /** Site origin for part links, e.g. https://awesomeled.xyz */
  origin: string;
  /** Link back to the design */
  url: string;
}

function escapeCell(text: string): string {
  return text.replace(/\|/g, '\\|');
}

export function bomToMarkdown(bom: Bom, options: BomExportOptions): string {
  const rows = (section: BomSection) =>
    bom.lines
      .filter((l) => l.section === section)
      .map((l) => {
        const name = l.path
          ? `[${escapeCell(l.name)}](${options.origin}${l.path})`
          : escapeCell(l.name);
        const detail = l.detail ? ` — ${escapeCell(l.detail)}` : '';
        return section === 'parts'
          ? `| ${qtyCell(l)} | ${name}${detail} | ${l.category} | ${unitCell(l)} | ${totalCell(l)} |`
          : `| ${qtyCell(l)} | ${name}${detail} | ${l.category} |`;
      });

  const out = [`# ${options.title} — bill of materials`, ''];
  const parts = rows('parts');
  if (parts.length) {
    out.push(
      '| Qty | Part | Category | Unit | Total |',
      '| ---: | --- | --- | ---: | ---: |',
      ...parts,
      '',
      `**Estimated total: ${bomSummary(bom)}.**`,
      ''
    );
  }
  const extras = rows('extras');
  if (extras.length) {
    out.push(
      'Also needed (sized by the power plan, not priced):',
      '',
      '| Qty | Item | Category |',
      '| ---: | --- | --- |',
      ...extras,
      ''
    );
  }
  out.push(`Design: ${options.url}`);
  return out.join('\n');
}

function csvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function bomToCsv(bom: Bom, options: BomExportOptions): string {
  const header = [
    'Section',
    'Category',
    'Part',
    'Detail',
    'Qty',
    'Unit',
    'Unit price (USD)',
    'Unit price high (USD)',
    'Total (USD)',
    'Total high (USD)',
    'Price as published',
    'Price note',
    'Link',
  ];
  const rows = bom.lines.map((l) => [
    l.section === 'parts' ? 'Part' : 'Also needed',
    l.category,
    l.name,
    l.detail,
    l.qty,
    l.unit,
    l.unitUSD != null ? Number(l.unitUSD.toFixed(4)) : null,
    l.unitMaxUSD != null ? Number(l.unitMaxUSD.toFixed(4)) : null,
    l.totalUSD != null ? Number(l.totalUSD.toFixed(2)) : null,
    l.totalMaxUSD != null ? Number(l.totalMaxUSD.toFixed(2)) : null,
    l.priceText,
    l.priceNote,
    l.path ? options.origin + l.path : null,
  ]);
  return (
    BYTE_ORDER_MARK + [header, ...rows].map((row) => row.map(csvCell).join(',') + '\r\n').join('')
  );
}

/** Plain text for forums and chat */
export function bomToText(bom: Bom, options: BomExportOptions): string {
  const out = [`${options.title} — bill of materials`, ''];
  for (const l of bom.lines.filter((l) => l.section === 'parts')) {
    const price = l.totalUSD != null ? totalCell(l) : (l.priceText ?? 'no price recorded');
    out.push(`${qtyCell(l)} × ${l.name} (${l.category}) — ${price}`);
  }
  out.push('', `Estimated total: ${bomSummary(bom)}`);
  const extras = bom.lines.filter((l) => l.section === 'extras');
  if (extras.length) {
    out.push('', 'Also needed:');
    for (const l of extras) out.push(`${qtyCell(l)} × ${l.name}`);
  }
  out.push('', options.url);
  return out.join('\n');
}
