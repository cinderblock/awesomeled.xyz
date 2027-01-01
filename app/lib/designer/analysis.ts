/**
 * One pass over a design: resolve its ids against the catalog, plan the
 * power, run every compatibility check, and build the bill of materials.
 * Pure; the page calls it on every change and renders the result.
 */

import {
  isRetired,
  withHost,
  type CatalogIndex,
  type ConnectorOption,
  type ControllerOption,
  type HostOption,
  type PixelOption,
  type ShifterOption,
  type SourceOption,
} from './catalog';
import {
  dataLines,
  evaluateConnector,
  evaluateController,
  evaluateShifter,
  evaluateSource,
  evaluateStandalone,
  sortIssues,
  type ConnectorFit,
  type ControllerFit,
  type Issue,
  type ShifterFit,
  type Slot,
  type SourceFit,
} from './compat';
import { buildBom, type Bom } from './bom';
import { layoutTotal, STANDALONE, type Design, type GroupDesign, type Layout } from './design';
import {
  CIRCUIT_LOAD_FACTOR,
  circuitsFor,
  effectiveVoltage,
  MAINS_VOLTS,
  mainsAmps,
  maxFps,
  maxPixelsForFps,
  planGroup,
  planString,
  planSystem,
  POWER_ADVISORY_WATTS,
  STRIP_DROP_FRACTION,
  stripDensities,
  universesFor,
  WIRE_DROP_FRACTION,
  type GroupPower,
  type PowerSettings,
  type SystemPower,
} from './electrical';
import {
  choosePowerParts,
  feedNeeds,
  planParts,
  powerDemand,
  powerPartIssues,
  type PowerParts,
} from './power';
import { formatNumber } from '../format-number';

export interface GroupAnalysis {
  index: number;
  design: GroupDesign;
  /** The group's name, or "Group N" */
  label: string;
  pixel: PixelOption | null;
  /** Rail voltage the group runs at */
  voltage: number;
  layout: Layout;
  pixels: number;
  controller: ControllerOption | null;
  shifter: ShifterOption | null;
  connector: ConnectorOption | null;
  power: GroupPower | null;
  /** Refresh ceiling of the longest string */
  fps: number | null;
  universes: number | null;
  controllerFit: ControllerFit | null;
  /** Data lines that would need level shifting */
  dataLines: number;
  shifterFit: ShifterFit | null;
  connectorFit: ConnectorFit | null;
  issues: Issue[];
}

/** A controller model used by the design, counted across the groups that share it */
export interface ControllerUse {
  /** The controller as it behaves on its host board, when it has one */
  controller: ControllerOption;
  /** The board it plugs into: the builder's choice, else the first it fits that is still on sale */
  host: HostOption | null;
  /** The builder chose the host (the link carries it) */
  hostChosen: boolean;
  /** Boards the database lists it for, those still on sale first */
  hosts: HostOption[];
  units: number;
  groups: number[];
  strings: number;
  pixels: number;
}

export interface MissingPart {
  slot: Slot;
  group?: number;
  id: string;
}

export interface Analysis {
  design: Design;
  groups: GroupAnalysis[];
  power: SystemPower;
  /** The supplies, fuses, holders and wire behind the power plan */
  powerParts: PowerParts;
  controllers: ControllerUse[];
  source: SourceOption | null;
  standalone: boolean;
  sourceFit: SourceFit | null;
  /** Art-Net / sACN universes across every group that has pixels */
  universes: number;
  /** Every issue, worst first */
  issues: Issue[];
  counts: { error: number; warning: number; info: number };
  /** Ids from the link that no longer exist in the database */
  missing: MissingPart[];
  bom: Bom;
}

function n(value: number, digits = 0): string {
  return formatNumber(value, { maximumFractionDigits: digits });
}

function groupLabel(group: GroupDesign, index: number): string {
  return group.name || `Group ${index + 1}`;
}

export function analyzeDesign(design: Design, catalog: CatalogIndex): Analysis {
  const missing: MissingPart[] = [];
  const lookup = <T>(map: Map<string, T>, id: string, slot: Slot, group?: number): T | null => {
    if (!id) return null;
    const hit = map.get(id);
    if (!hit) missing.push({ slot, group, id });
    return hit ?? null;
  };
  const standard: PowerSettings = {
    brightness: design.brightness,
    feedAmps: design.feedAmps,
    wireMeters: design.wireMeters,
  };

  // Resolve parts
  const parts = design.groups.map((group, index) => {
    const pixel = lookup(catalog.pixels, group.pixel, 'pixels', index);
    return {
      index,
      design: group,
      label: groupLabel(group, index),
      pixel,
      voltage: effectiveVoltage(pixel, group.voltage),
      layout: group.layout,
      pixels: layoutTotal(group.layout),
      controller: lookup(catalog.controllers, group.controller, 'controller', index),
      shifter: lookup(catalog.shifters, group.shifter, 'shifter', index),
      connector: lookup(catalog.connectors, group.connector, 'connector', index),
    };
  });

  // Plan power. How many feeds there are, and what each carries, doesn't
  // depend on the fuses and wire: a first plan with the standard ratings says
  // what to look for, and the plan that counts sizes the feeds with the real
  // parts.
  const planWith = (settings: PowerSettings) =>
    parts.map((g) =>
      g.pixel ? planGroup(g.pixel, g.layout, g.voltage, settings, g.design.perMeter) : null
    );
  const powerCatalog = {
    supplies: [...catalog.supplies.values()],
    fuses: [...catalog.fuses.values()],
    holders: [...catalog.holders.values()],
    wires: [...catalog.wires.values()],
  };
  const demand = powerDemand(planWith(standard), design.wireMeters, design.outdoor);
  const plan = planParts(demand, powerCatalog, {
    fuse: lookup(catalog.fuses, design.fuse, 'fuse'),
    wire: lookup(catalog.wires, design.wire, 'wire'),
  });
  const planned = planWith({ ...standard, fuseSizes: plan.fuseSizes, wires: plan.wires });
  const resolved = parts.map((g, i) => ({ ...g, power: planned[i] }));

  // Controllers shared between groups: their strings add up
  const uses = new Map<string, ControllerUse>();
  for (const g of resolved) {
    if (!g.controller) continue;
    const use = uses.get(g.controller.id) ?? {
      controller: g.controller,
      host: null,
      hostChosen: false,
      hosts: [],
      units: 1,
      groups: [],
      strings: 0,
      pixels: 0,
    };
    use.groups.push(g.index);
    use.strings += g.layout.strings;
    use.pixels += g.pixels;
    uses.set(g.controller.id, use);
  }

  // Host boards: one per controller model, whichever group chose it. A
  // controller that takes no host ignores the key.
  const hostIssues = new Map<string, Omit<Issue, 'group'>[]>();
  for (const use of uses.values()) {
    const c = use.controller;
    use.hosts = c.hostIds
      .map((id) => catalog.hosts.get(id))
      .filter((h): h is HostOption => h != null);
    if (!c.requiresHost && use.hosts.length === 0) continue;
    const notes: Omit<Issue, 'group'>[] = [];
    const chosenId = use.groups.map((i) => design.groups[i].host).find(Boolean) ?? '';
    const chosen = lookup(catalog.hosts, chosenId, 'host', use.groups[0]);
    use.host = chosen ?? use.hosts[0] ?? null;
    use.hostChosen = chosen != null;
    if (chosen && use.hosts.length > 0 && !use.hosts.includes(chosen)) {
      notes.push({
        severity: 'warning',
        code: 'host-unlisted',
        slot: 'host',
        message: `${c.name} isn't recorded as fitting ${chosen.name}.`,
        fix: `It is listed for ${use.hosts.map((h) => h.name).join(', ')}. Confirm the pinout and the fit before buying.`,
      });
    }
    if (use.host && isRetired(use.host.status)) {
      notes.push({
        severity: 'warning',
        code: 'retired',
        slot: 'host',
        message: `${use.host.name} is discontinued and may be hard to buy.`,
        fix: use.hosts.some((h) => h !== use.host && !isRetired(h.status))
          ? 'Another board it fits is still available.'
          : undefined,
      });
    }
    hostIssues.set(c.id, notes);
    if (use.host) use.controller = withHost(c, use.host);
  }

  const groups: GroupAnalysis[] = resolved.map((raw) => {
    // From here on the controller is the one on its host board
    const g = {
      ...raw,
      controller: raw.controller ? uses.get(raw.controller.id)!.controller : null,
    };
    const issues: Issue[] = [];
    const add = (issue: Omit<Issue, 'group'>) => issues.push({ ...issue, group: g.index });
    const { pixel, power, layout } = g;

    // Pixels and layout
    const fps = pixel ? maxFps(pixel, layout.perString) : null;
    if (pixel) {
      if (isRetired(pixel.status)) {
        add({
          severity: 'warning',
          code: 'retired',
          slot: 'pixels',
          message: `${pixel.name} is discontinued and may be hard to buy.`,
        });
      }
      if (pixel.voltage == null) {
        add({
          severity: 'info',
          code: 'voltage-unknown',
          slot: 'pixels',
          message: `${pixel.name}'s supply voltage isn't recorded; assuming ${n(g.voltage, 1)} V.`,
        });
      }
      if (pixel.ampsBasis === 'typical') {
        add({
          severity: 'info',
          code: 'power-estimated',
          slot: 'power',
          message: `No LED current is recorded for ${pixel.name}; power assumes ${n(pixel.channelAmps * 1000)} mA per channel.`,
          fix:
            pixel.kind === 'ic'
              ? 'Driver ICs run whatever LEDs the strip or node maker fitted — check the product listing.'
              : 'Check the datasheet for the real figure.',
        });
      }
      if (pixel.maxPerString != null && layout.perString > pixel.maxPerString) {
        add({
          severity: 'warning',
          code: 'string-limit',
          slot: 'layout',
          message: `${pixel.name} strings are only reliable to about ${n(pixel.maxPerString)} pixels; ${layout.lengths ? 'the longest is' : 'these are'} ${n(layout.perString)}.`,
          fix: pixel.maxPerStringNotes,
        });
      }
      if (fps != null && fps < design.targetFps) {
        const reach = maxPixelsForFps(pixel, design.targetFps);
        add({
          severity: 'warning',
          code: 'refresh',
          slot: 'layout',
          message: `${n(layout.perString)} pixels per string tops out at about ${n(fps, fps < 10 ? 1 : 0)} fps, below the ${n(design.targetFps)} fps target.`,
          fix: reach
            ? `Use strings of ${n(reach)} pixels or fewer on more outputs: strings refresh in parallel.`
            : undefined,
        });
      }
      if (pixel.backupLine) {
        add({
          severity: 'info',
          code: 'backup-line',
          slot: 'pixels',
          message: `${pixel.name} has a backup data line, so one dead pixel doesn't take out the rest.`,
          fix: 'Between pixels it needs four conductors; at the controller end tie the backup input as the datasheet shows.',
        });
      }
    }

    // Power feeds
    if (power && power.longest.feeds > 1) {
      const s = power.longest;
      add({
        severity: 'info',
        code: 'injection',
        slot: 'power',
        message: `${layout.lengths ? 'The longest string' : 'Each string'} needs power at ${s.feeds === 2 ? 'both ends' : `${n(s.feeds)} points (both ends and about every ${n(s.spacing)} pixels)`} ${
          s.strip?.limits
            ? `to keep the voltage lost in the strip's own copper under about ${n(STRIP_DROP_FRACTION * 100)}% of the ${n(g.voltage, 1)} V rail`
            : `to keep each feed at ${n(design.feedAmps, 1)} A or less`
        }.`,
      });
    }
    // A strip's own loss takes its pixels per meter: ask where it could change the plan
    if (pixel && power && g.design.perMeter == null) {
      const s = power.longest;
      const [sparsest] = stripDensities(pixel);
      const amps = power.pixelMaxAmps;
      const { feeds } = planString(s.pixels, 1, amps, g.voltage, standard, sparsest);
      if (feeds > s.feeds) {
        add({
          severity: 'info',
          code: 'strip-density',
          slot: 'layout',
          message:
            "Are these pixels on a strip? Enter its pixels per meter, so the plan counts the voltage lost in the strip's own copper.",
          fix: `At ${sparsest} pixels per meter, ${layout.lengths ? 'the longest string' : 'each string'} would need ${n(feeds)} feeds instead of ${n(s.feeds)}.`,
        });
      }
    }
    // Any string can have the worst feed: a shorter one may have fewer
    const lossy = (power?.strings ?? [])
      .filter((s) => !s.wire.ok && s.wire.dropFraction > WIRE_DROP_FRACTION)
      .sort((a, b) => b.wire.dropFraction - a.wire.dropFraction)[0];
    if (lossy) {
      const w = lossy.wire;
      add({
        severity: 'warning',
        code: 'wire-run',
        slot: 'power',
        message: `Over ${n(design.wireMeters, 1)} m, ${plan.wireChosen ? '' : 'even '}${w.awg} AWG loses ${n(w.dropFraction * 100)}% of the ${n(g.voltage, 1)} V rail at ${n(lossy.feedAmps, 1)} A (the target is ${n(WIRE_DROP_FRACTION * 100)}%).`,
        fix: plan.wireChosen
          ? 'Choose a heavier wire, move the supply closer, or split the feeds further.'
          : 'Move the supply closer, split the feeds further, or use a higher-voltage pixel.',
      });
    }

    // Controller
    const use = g.controller ? uses.get(g.controller.id) : undefined;
    const controllerFit = g.controller
      ? evaluateController(g.controller, {
          pixel,
          voltage: g.voltage,
          layout,
          totalStrings: use?.strings ?? layout.strings,
          totalPixels: use?.pixels ?? g.pixels,
          power,
          targetFps: design.targetFps,
          outdoor: design.outdoor,
          hasShifter: !!g.shifter,
        })
      : null;
    if (controllerFit && use) {
      use.units = Math.max(use.units, controllerFit.units);
      for (const issue of controllerFit.issues) {
        // A shared controller reports its unit count once, on its first group
        if (issue.code === 'multiple-units' && use.groups[0] !== g.index) continue;
        add(issue);
      }
      // ...and what there is to say about its host board
      if (use.groups[0] === g.index) hostIssues.get(use.controller.id)?.forEach(add);
    }

    // Level shifter
    const lines = dataLines(layout, pixel);
    const shifterFit = g.shifter
      ? evaluateShifter(g.shifter, { controller: g.controller, pixel, voltage: g.voltage, lines })
      : null;
    shifterFit?.issues.forEach(add);

    // Connector
    const connectorFit = g.connector
      ? evaluateConnector(g.connector, {
          pixel,
          voltage: g.voltage,
          power,
          controller: g.controller,
          outdoor: design.outdoor,
        })
      : null;
    connectorFit?.issues.forEach(add);

    return {
      ...g,
      fps,
      universes: pixel ? universesFor(pixel, g.pixels) : null,
      controllerFit,
      dataLines: lines,
      shifterFit,
      connectorFit,
      issues,
    };
  });

  const power = planSystem(groups.map((g) => g.power));
  const powerParts = choosePowerParts({
    demand,
    plan,
    groups: planned,
    rails: power.rails,
    catalog: powerCatalog,
    catalogIndex: catalog,
    chosen: {
      supplies: design.supplies
        .map((id) => lookup(catalog.supplies, id, 'supply'))
        .filter((s) => s != null),
      holder: lookup(catalog.holders, design.holder, 'holder'),
    },
  });
  const controllers = [...uses.values()];
  const standalone = design.source === STANDALONE;
  const source = standalone ? null : lookup(catalog.sources, design.source, 'source');
  const system: Issue[] = [];

  for (const part of missing) {
    system.push({
      severity: 'warning',
      code: 'missing-part',
      slot: part.slot,
      group: part.group,
      message: `This design refers to “${part.id}”, which isn't in the database (renamed or removed).`,
      fix: 'Choose a replacement for that part.',
    });
  }

  // Total current through a controller board (first feed of every string)
  for (const use of uses.values()) {
    const limit = use.controller.boardAmps;
    if (limit == null) continue;
    let through = 0;
    for (const index of use.groups) {
      const p = groups[index].power;
      if (!p) continue;
      for (const s of p.strings) {
        through +=
          Math.min(
            s.feedAmps,
            use.controller.outputAmps ?? use.controller.outputFuseAmps ?? Infinity
          ) * s.count;
      }
    }
    const perUnit = through / use.units;
    if (perUnit > limit) {
      system.push({
        severity: 'warning',
        code: 'board-current',
        slot: 'power',
        group: use.groups[0],
        message: `${use.controller.name} can pass ${n(limit, 1)} A in total; feeding every string's first section through it adds up to about ${n(perUnit, 1)} A${use.units > 1 ? ' per unit' : ''}.`,
        fix: 'Power some strings straight from the supply and take only data from the controller.',
      });
    }
  }

  if (power.warning === 'strong') {
    system.push({
      severity: 'warning',
      code: 'power-strong',
      slot: 'power',
      message: `At up to ${n(power.maxWatts)} W this is serious power: undersized wiring or missing fuses can start fires.`,
      fix: 'Fuse every feed, size the wire for its fuse, and strongly consider having someone experienced (or a licensed electrician) check the plan before you build.',
    });
  } else if (power.warning === 'advisory') {
    system.push({
      severity: 'warning',
      code: 'power-advisory',
      slot: 'power',
      message: `Above about ${POWER_ADVISORY_WATTS} W, wire gauge, fusing, and power injection start to matter (this design can draw ${n(power.maxWatts)} W).`,
      fix: 'Follow the feed, fuse, and wire guidance below, and read up or ask experienced builders before ordering.',
    });
  }
  // What the supplies take from the wall
  const wallAmps = power.rails.reduce(
    (sum, rail, i) => sum + mainsAmps(rail.designWatts, powerParts.supplies[i].supply),
    0
  );
  const circuits = circuitsFor(wallAmps, 15);
  if (circuits > 1) {
    const larger = circuitsFor(wallAmps, 20);
    const split =
      larger === 1
        ? `Use one 20 A circuit, or split them between ${circuits} circuits of 15 A, each on its own breaker`
        : `Split them between at least ${circuits} circuits of 15 A${larger < circuits ? `, or ${larger} of 20 A` : ''}, each on its own breaker`;
    const plain = powerParts.supplies.some((pick) => !pick.supply?.pfc);
    system.push({
      severity: 'warning',
      code: 'mains-circuit',
      slot: 'supply',
      message: `The supplies draw about ${n(wallAmps)} A from ${MAINS_VOLTS} V mains, more than one 15 A household circuit can carry for hours (${n(15 * CIRCUIT_LOAD_FACTOR)} A).`,
      fix: `${split} and with nothing else on it. Put no more than ${n(15 * CIRCUIT_LOAD_FACTOR)} A on any 15 A outlet or power strip.${plain ? ' Supplies with power-factor correction (PFC) would cut this current roughly in half.' : ''} On 230 V it is about half.`,
    });
  }
  if (power.rails.length > 1) {
    system.push({
      severity: 'info',
      code: 'mixed-rails',
      slot: 'power',
      message: `${power.rails.map((r) => `${n(r.voltage, 1)} V`).join(' and ')} pixels need separate supplies.`,
      fix: 'Never join the positive rails; do join every ground, including the controller’s.',
    });
  }
  system.push(...powerPartIssues(powerParts, power.rails, feedNeeds(planned), powerCatalog));

  // Pattern source
  const sourceFit = source
    ? evaluateSource(
        source,
        controllers.map((u) => u.controller)
      )
    : null;
  if (sourceFit) system.push(...sourceFit.issues);
  if (standalone) system.push(...evaluateStandalone(controllers.map((u) => u.controller)));

  // Shared controllers can raise the same point from several groups
  const seen = new Set<string>();
  const issues = sortIssues([...system, ...groups.flatMap((g) => g.issues)]).filter((issue) => {
    const key = `${issue.code}|${issue.group ?? ''}|${issue.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    design,
    groups,
    power,
    powerParts,
    controllers,
    source,
    standalone,
    sourceFit,
    universes: groups.reduce((sum, g) => sum + (g.universes ?? 0), 0),
    issues,
    counts: {
      error: issues.filter((i) => i.severity === 'error').length,
      warning: issues.filter((i) => i.severity === 'warning').length,
      info: issues.filter((i) => i.severity === 'info').length,
    },
    missing,
    bom: buildBom({ design, groups, controllers, power, powerParts, source, catalog }),
  };
}
