import { describe, expect, test } from 'bun:test';
import {
  analyzeDesign,
  bomSummary,
  bomToCsv,
  bomToMarkdown,
  bomToText,
  parseDesign,
  type Analysis,
  type BomLine,
} from '../../app/lib/designer';
import { fixtureIndex } from './fixtures';

const index = fixtureIndex();
const analyze = (query: string): Analysis =>
  analyzeDesign(parseDesign(new URLSearchParams(query)), index);
const codes = (a: Analysis) => a.issues.map((i) => i.code);
const line = (a: Analysis, key: string): BomLine => {
  const hit = a.bom.lines.find((l) => l.key === key);
  if (!hit) throw new Error(`no BOM line "${key}" in ${a.bom.lines.map((l) => l.key).join(', ')}`);
  return hit;
};

describe('an empty design', () => {
  const a = analyze('');

  test('has nothing to report', () => {
    expect(a.issues).toEqual([]);
    expect(a.counts).toEqual({ error: 0, warning: 0, info: 0 });
    expect(a.bom.lines).toEqual([]);
    expect(a.power.maxWatts).toBe(0);
    expect(a.groups).toHaveLength(1);
    expect(a.groups[0].pixel).toBeNull();
    expect(a.groups[0].label).toBe('Group 1');
  });
});

describe('a complete single-group design', () => {
  // 8 × 500 RGB5 on a 16-output controller, pigtail connectors, free sequencer
  const a = analyze('p=rgb5&x=8&n=500&c=big16&k=pigtail&g=seq');
  const g = a.groups[0];

  test('resolves every part', () => {
    expect(g.pixel?.name).toBe('RGB5');
    expect(g.controller?.name).toBe('Big16');
    expect(g.connector?.name).toBe('Pigtail');
    expect(a.source?.name).toBe('Sequencer');
    expect(a.missing).toEqual([]);
  });

  test('plans the power', () => {
    expect(g.pixels).toBe(4000);
    expect(g.voltage).toBe(5);
    expect(a.power.maxWatts).toBeCloseTo(1200, 6);
    expect(a.power.rails).toHaveLength(1);
    expect(a.power.rails[0].supply).toEqual({ count: 5, watts: 300 });
    expect(g.power?.longest.feeds).toBe(9);
    expect(a.power.warning).toBe('strong');
  });

  test('computes refresh and universes', () => {
    expect(g.fps).toBeCloseTo(66.67, 2);
    expect(a.universes).toBe(24);
  });

  test('is compatible, with the expected warnings and notes', () => {
    expect(a.counts.error).toBe(0);
    expect(g.controllerFit?.ok).toBe(true);
    expect(g.controllerFit?.units).toBe(1);
    expect(a.sourceFit?.shared).toEqual(['artnet', 'sacn']);
    expect(codes(a)).toContain('power-strong');
    expect(codes(a)).toContain('injection');
    expect(codes(a)).toContain('supply-split');
    expect(codes(a)).not.toContain('power-advisory');
  });

  test('issues carry their group index, not a text prefix', () => {
    const injection = a.issues.find((i) => i.code === 'injection');
    expect(injection?.group).toBe(0);
    expect(injection?.message.startsWith('Each string')).toBe(true);
    expect(a.issues.find((i) => i.code === 'power-strong')?.group).toBeUndefined();
  });

  test('issues are sorted worst first', () => {
    const ranks = a.issues.map((i) => ['error', 'warning', 'info'].indexOf(i.severity));
    expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
  });

  test('bill of materials', () => {
    const pixels = line(a, 'pixel:rgb5@5');
    expect(pixels.qty).toBe(4000);
    expect(pixels.unitUSD).toBe(0.06); // the 1000+ tier
    expect(pixels.totalUSD).toBeCloseTo(240, 6);
    expect(pixels.priceNote).toContain('LCSC');
    expect(pixels.priceNote).toContain('1,000+');

    const ctrl = line(a, 'controller:big16');
    expect(ctrl.qty).toBe(1);
    expect(ctrl.totalUSD).toBe(280);
    expect(ctrl.detail).toBe('8 of 16 outputs used');

    const conn = line(a, 'connector:pigtail');
    expect(conn.qty).toBe(8);
    expect(conn.unit).toBe('pairs');
    expect(conn.totalUSD).toBeNull();

    expect(line(a, 'source:seq').totalUSD).toBe(0);

    expect(a.bom.totalUSD).toBeCloseTo(520, 6);
    expect(a.bom.priced).toBe(3);
    expect(a.bom.unpriced).toBe(1);
  });

  test('extras are sized by the power plan and never priced', () => {
    const supply = line(a, 'supply:5');
    expect(supply.section).toBe('extras');
    expect(supply.qty).toBe(5);
    expect(supply.name).toContain('300 W');
    const fuse = line(a, 'fuse:5');
    expect(fuse.qty).toBe(72); // 8 strings × 9 feeds
    expect(a.bom.lines.filter((l) => l.section === 'extras').every((l) => l.totalUSD == null)).toBe(
      true
    );
    const wire = a.bom.lines.find((l) => l.category === 'Feed wire');
    expect(wire?.qty).toBe(72);
    expect(wire?.unit).toBe('runs');
  });
});

describe('pixels on a strip', () => {
  const note = (a: Analysis, code: string) => a.issues.find((i) => i.code === code);

  test('asks for the pixels per meter when they could change the plan', () => {
    // 300 pixels at 20%: 3.6 A, which one feed can carry
    const a = analyze('p=rgb5&x=1&n=300&b=20&c=');
    expect(a.groups[0].power?.longest.feeds).toBe(1);
    expect(note(a, 'strip-density')).toMatchObject({ severity: 'info', slot: 'layout', group: 0 });
    expect(note(a, 'strip-density')?.fix).toBe(
      'At 30 pixels per meter, each string would need 3 feeds instead of 1.'
    );
  });

  test('says nothing where the current per feed already decides', () => {
    expect(codes(analyze('p=rgb5&x=1&n=300&c='))).not.toContain('strip-density');
    expect(codes(analyze('p=rgb5&x=1&n=10&c='))).not.toContain('strip-density');
  });

  test('counts the strip’s loss once they are given, and says why the feeds are there', () => {
    const a = analyze('p=rgb5&x=1&n=300&b=20&c=&m=60');
    expect(codes(a)).not.toContain('strip-density');
    expect(a.groups[0].power?.longest.feeds).toBe(3);
    expect(note(a, 'injection')?.message).toBe(
      "Each string needs power at 3 points (both ends and about every 150 pixels) to keep the voltage lost in the strip's own copper under about 10% of the 5 V rail."
    );
    // The fuses and wire follow the feeds
    expect(a.powerParts.demand.feeds).toBe(3);
  });

  test('each group has its own strip', () => {
    const a = analyze('p=rgb5&x=1&n=300&c=&m=60&p=rgb5&x=1&n=300&c=&m=&b=20');
    expect(a.groups.map((g) => g.power?.longest.strip?.meters ?? null)).toEqual([5, null]);
    expect(a.groups.map((g) => g.power?.longest.feeds)).toEqual([3, 1]);
  });
});

describe('level shifting in a design', () => {
  test('a 3.3 V board with 5 V pixels warns until a shifter is added', () => {
    const without = analyze('p=rgb5&x=6&n=100&c=mb-esp');
    expect(codes(without)).toContain('level-shift');
    expect(without.groups[0].dataLines).toBe(6);

    const withShifter = analyze('p=rgb5&x=6&n=100&c=mb-esp&l=quad');
    expect(codes(withShifter)).not.toContain('level-shift');
    expect(withShifter.groups[0].shifterFit?.qty).toBe(2);
    const part = line(withShifter, 'shifter:quad');
    expect(part.qty).toBe(2);
    expect(part.unitUSD).toBe(0.9);
    expect(part.detail).toBe('6 data lines, 4 per part');
  });
});

describe('several groups', () => {
  // two groups share one 4-output controller: 3 + 3 strings -> 2 units
  const a = analyze('p=rgb5&x=3&n=100&c=async4&gn=Roof&p=rgb5&x=3&n=200&c=async4');

  test('strings on a shared controller add up', () => {
    expect(a.controllers).toHaveLength(1);
    expect(a.controllers[0].strings).toBe(6);
    expect(a.controllers[0].units).toBe(2);
    expect(a.controllers[0].groups).toEqual([0, 1]);
    const ctrl = line(a, 'controller:async4');
    expect(ctrl.qty).toBe(2);
    expect(ctrl.totalUSD).toBe(90);
    expect(ctrl.detail).toBe('6 of 8 outputs used, shared by Roof, Group 2');
  });

  test('the unit count is reported once', () => {
    expect(a.issues.filter((i) => i.code === 'multiple-units')).toHaveLength(1);
  });

  test('each group reports its own issues', () => {
    const injection = a.issues.filter((i) => i.code === 'injection');
    expect(injection.map((i) => i.group)).toEqual([0, 1]);
    expect(a.groups.map((g) => g.label)).toEqual(['Roof', 'Group 2']);
    expect(a.groups[1].issues.every((i) => i.group === 1)).toBe(true);
  });

  test('the same pixel in two groups is one purchase at the volume price', () => {
    const pixels = line(a, 'pixel:rgb5@5');
    expect(pixels.qty).toBe(900);
    expect(pixels.unitUSD).toBe(0.1); // 900 is below the 1000 tier
    expect(pixels.detail).toBe('Roof: 3 × 100; Group 2: 3 × 200');
  });

  test('mixed voltages get separate rails and a note', () => {
    const mixed = analyze('p=rgb5&x=1&n=100&c=&p=rgb12&x=2&n=100&c=');
    expect(mixed.power.rails.map((r) => r.voltage)).toEqual([5, 12]);
    expect(codes(mixed)).toContain('mixed-rails');
    expect(mixed.bom.lines.filter((l) => l.category === 'Power supply')).toHaveLength(2);
  });
});

describe('hard incompatibilities', () => {
  test('a clocked pixel on a data-only controller', () => {
    const a = analyze('p=clk5&x=1&n=100&c=async4');
    expect(a.counts.error).toBeGreaterThan(0);
    expect(codes(a)).toContain('clock-line');
    expect(a.groups[0].controllerFit?.ok).toBe(false);
  });

  test('a source that can’t reach the controller', () => {
    const a = analyze('p=rgb5&x=1&n=100&c=async4&g=ddponly');
    expect(codes(a)).toContain('source-protocol');
    expect(a.sourceFit?.ok).toBe(false);
  });

  test('standalone playback on a controller that needs a live source', () => {
    const a = analyze('p=rgb5&x=1&n=100&c=async4&g=standalone');
    expect(a.standalone).toBe(true);
    expect(a.source).toBeNull();
    expect(codes(a)).toContain('standalone-unsupported');
    expect(codes(analyze('p=rgb5&x=1&n=100&c=big16&g=standalone'))).not.toContain(
      'standalone-unsupported'
    );
  });
});

describe('layout checks', () => {
  test('long strings fall below the refresh target', () => {
    const a = analyze('p=rgb5&x=1&n=2000&c=');
    const issue = a.issues.find((i) => i.code === 'refresh');
    expect(issue?.severity).toBe('warning');
    expect(issue?.fix).toContain('1,111');
    // raising the target makes a shorter string fail too
    expect(codes(analyze('p=rgb5&x=1&n=600&c='))).not.toContain('refresh');
    expect(codes(analyze('p=rgb5&x=1&n=600&c=&f=60'))).toContain('refresh');
  });

  test('a hardware string limit is flagged with its explanation', () => {
    const issue = analyze('p=clk5&x=1&n=300&c=').issues.find((i) => i.code === 'string-limit');
    expect(issue?.severity).toBe('warning');
    expect(issue?.fix).toBe('Clock degrades along the string.');
    expect(codes(analyze('p=clk5&x=1&n=250&c='))).not.toContain('string-limit');
  });

  test('pixel notes: backup line, discontinued, estimated power', () => {
    expect(codes(analyze('p=rgb12&x=1&n=10&c='))).toContain('backup-line');
    expect(codes(analyze('p=deep5&x=1&n=10&c='))).toContain('retired');
    const bare = analyze('p=bare&x=1&n=10&c=');
    expect(codes(bare)).toContain('power-estimated');
    expect(codes(bare)).toContain('voltage-unknown');
  });
});

describe('power settings', () => {
  test('brightness shrinks supplies and feeds but not the safety warning', () => {
    const dim = analyze('p=rgb5&x=8&n=500&c=&b=25');
    expect(dim.power.maxWatts).toBeCloseTo(1200, 6);
    expect(dim.power.designWatts).toBeCloseTo(300, 6);
    expect(dim.power.rails[0].supply).toEqual({ count: 2, watts: 200 });
    expect(dim.groups[0].power?.longest.feeds).toBe(2);
    expect(codes(dim)).toContain('power-strong');
  });

  test('small systems stay quiet; mid-sized ones get the advisory', () => {
    expect(codes(analyze('p=rgb5&x=1&n=30&c='))).not.toContain('power-advisory');
    const mid = analyze('p=rgb5&x=1&n=150&c=');
    expect(codes(mid)).toContain('power-advisory');
    expect(codes(mid)).not.toContain('power-strong');
  });

  test('a very long feed run that no wire in the table can serve', () => {
    const a = analyze('p=rgb5&x=1&n=200&c=&w=60');
    expect(codes(a)).toContain('wire-run');
    expect(codes(analyze('p=rgb5&x=1&n=200&c='))).not.toContain('wire-run');
  });

  test('feeds go in at both ends, then evenly between them', () => {
    const message = (query: string) =>
      analyze(query).issues.find((i) => i.code === 'injection')?.message;
    expect(message('p=rgb5&x=1&n=60&c=')).toBeUndefined(); // 3.6 A: one feed
    expect(message('p=rgb5&x=1&n=100&c=')).toContain('needs power at both ends to keep');
    expect(message('p=rgb5&x=1&n=500&c=')).toContain(
      'at 9 points (both ends and about every 63 pixels)'
    );
  });

  test('the feed run is judged by the worst string, not the longest', () => {
    // 70 px = 4.2 A splits into two feeds of 2.1 A; 60 px = 3.6 A stays in one
    const a = analyze('p=rgb5&x=2&n=70.60&c=&w=20');
    expect(a.groups[0].power?.longest.wire.ok).toBe(true);
    expect(a.issues.find((i) => i.code === 'wire-run')?.message).toContain('at 3.6 A');
  });

  test('more than one household circuit can carry is a warning', () => {
    const mains = (query: string) => analyze(query).issues.find((i) => i.code === 'mains-circuit');
    // No supply in this database: 85% efficient, no power-factor correction.
    // 600 W of pixels takes 11.8 A at 120 V, and a 15 A circuit gives 12 A for hours.
    expect(mains('p=rgb5&x=4&n=500&c=')).toBeUndefined();
    // 750 W takes 14.7 A: too much for that, but not for a 20 A circuit's 16 A
    const over = mains('p=rgb5&x=5&n=500&c=');
    expect(over).toMatchObject({ severity: 'warning', slot: 'supply' });
    expect(over?.message).toContain('about 15 A from 120 V mains');
    expect(over?.fix).toStartWith('Use one 20 A circuit, or split them between 2 circuits of 15 A');
    expect(over?.fix).toContain('power-factor correction');
    // 1,200 W takes 23.5 A: two circuits of either size
    expect(mains('p=rgb5&x=8&n=500&c=')?.fix).toStartWith(
      'Split them between at least 2 circuits of 15 A, each on its own breaker'
    );
    // 2,400 W takes 47.1 A
    expect(mains('p=rgb5&x=16&n=500&c=')?.fix).toStartWith(
      'Split them between at least 4 circuits of 15 A, or 3 of 20 A'
    );
    // The design brightness counts: that is what the supplies are sized for
    expect(mains('p=rgb5&x=5&n=500&c=&b=50')).toBeUndefined();
  });

  test('a driver IC runs at the chosen string voltage', () => {
    const at12 = analyze('p=ic-ic12&x=1&n=100&c=');
    expect(at12.groups[0].voltage).toBe(12);
    expect(at12.power.maxWatts).toBeCloseTo(100 * 3 * 0.019 * 12, 6);
    const at5 = analyze('p=ic-ic12&x=1&n=100&c=&v=5');
    expect(at5.groups[0].voltage).toBe(5);
    expect(at5.power.maxWatts).toBeCloseTo(100 * 3 * 0.019 * 5, 6);
    expect(at5.bom.lines[0].name).toBe('IC12, 5 V');
    // a voltage the part can't run at is ignored
    expect(analyze('p=ic-ic12&x=1&n=100&c=&v=24').groups[0].voltage).toBe(12);
  });
});

describe('controller current', () => {
  test('feeding every string through a small board is flagged', () => {
    // Async4: 8 A board, 3 A outputs. 4 strings × 3 A first feed = 12 A
    const a = analyze('p=rgb5&x=4&n=100&c=async4');
    expect(codes(a)).toContain('board-current');
    expect(codes(analyze('p=rgb5&x=2&n=100&c=async4'))).not.toContain('board-current');
  });
});

describe('driver chips that run several pixels', () => {
  test('are bought once per few pixels', () => {
    const a = analyze('p=ic-ic-triple&x=2&n=100&c=');
    expect(a.groups[0].pixels).toBe(200);
    expect(a.power.maxWatts).toBeCloseTo(200 * 3 * 0.018 * 12, 6);
    const chips = line(a, 'pixel:ic-ic-triple@12');
    expect(chips.qty).toBe(67); // 200 pixels ÷ 3 per chip, rounded up
    expect(chips.totalUSD).toBeCloseTo(67 * 0.3, 6);
    expect(chips.detail).toContain('one chip per 3 pixels (200 pixels)');
  });
});

describe('controllers with a device-wide pixel limit', () => {
  test('pixels on groups sharing the controller add up', () => {
    // 1,500 + 1,500 pixels on a 2,400-pixel device: two units
    const a = analyze('p=rgb5&x=3&n=500&c=total8&p=rgb5&x=3&n=500&c=total8');
    expect(a.controllers[0].pixels).toBe(3000);
    expect(a.controllers[0].units).toBe(2);
    expect(line(a, 'controller:total8').qty).toBe(2);
    expect(a.issues.filter((i) => i.code === 'multiple-units')).toHaveLength(1);
  });
});

describe('parts that left the database', () => {
  const a = analyze('p=gone-pixel&x=1&n=100&c=gone-controller&l=gone-shifter&g=gone-source');

  test('are reported, not silently dropped', () => {
    expect(a.missing.map((m) => m.id).sort()).toEqual([
      'gone-controller',
      'gone-pixel',
      'gone-shifter',
      'gone-source',
    ]);
    const issues = a.issues.filter((i) => i.code === 'missing-part');
    expect(issues).toHaveLength(4);
    expect(issues.every((i) => i.severity === 'warning')).toBe(true);
    expect(a.groups[0].pixel).toBeNull();
  });
});

describe('choosing the host board', () => {
  const use = (a: Analysis, id: string) => a.controllers.find((u) => u.controller.id === id)!;

  test('left alone, it is the first board still on sale', () => {
    const a = analyze('p=rgb5&x=4&n=100&c=ad-shield4');
    const u = use(a, 'ad-shield4');
    expect(u.host?.id).toBe('mb-esp');
    expect(u.hostChosen).toBe(false);
    expect(u.hosts.map((h) => h.id)).toEqual(['mb-esp', 'mb-oldboard']);
    expect(u.controller.hostName).toBe('ESP Board');
    expect(a.groups[0].controller?.hostName).toBe('ESP Board');
    expect(codes(a)).not.toContain('retired');
  });

  test('the chosen board is the one priced, checked and named', () => {
    const a = analyze('p=rgb5&x=4&n=100&c=ad-shield4&h=mb-oldboard');
    const u = use(a, 'ad-shield4');
    expect(u.host?.id).toBe('mb-oldboard');
    expect(u.hostChosen).toBe(true);
    const host = line(a, 'host:ad-shield4');
    expect(host.name).toBe('Old Board');
    expect(host.path).toBe('/microboards/oldboard');
    expect(host.totalUSD).toBe(4);
    expect(host.detail).toBe('Shield 4 plugs into it; also fits ESP Board');
    expect(a.issues.find((i) => i.code === 'requires-host')?.message).toBe(
      'Shield 4 is an add-on for a dev board (Old Board).'
    );
    // A retired pick is flagged on the host slot, with the way out
    const retired = a.issues.find((i) => i.code === 'retired' && i.slot === 'host');
    expect(retired).toMatchObject({
      severity: 'warning',
      group: 0,
      message: 'Old Board is discontinued and may be hard to buy.',
      fix: 'Another board it fits is still available.',
    });
  });

  test('a board the adapter is not listed for is kept, with a warning', () => {
    const a = analyze('p=rgb5&x=4&n=100&c=ad-shield4&h=mb-pi');
    const host = line(a, 'host:ad-shield4');
    expect(host.name).toBe('PiBoard');
    expect(host.totalUSD).toBe(35);
    // The list must not say it fits, next to the warning that it may not
    expect(host.detail).toBe('not listed for Shield 4, which fits ESP Board, Old Board');
    expect(a.issues.find((i) => i.code === 'host-unlisted')).toMatchObject({
      severity: 'warning',
      slot: 'host',
      message: "Shield 4 isn't recorded as fitting PiBoard.",
      fix: 'It is listed for ESP Board, Old Board. Confirm the pinout and the fit before buying.',
    });
  });

  test('a board the database no longer has is reported, and the default stands in', () => {
    const a = analyze('p=rgb5&x=4&n=100&c=ad-shield4&h=mb-gone');
    expect(a.missing.map((m) => m.id)).toEqual(['mb-gone']);
    expect(codes(a)).toContain('missing-part');
    const u = use(a, 'ad-shield4');
    expect(u.host?.id).toBe('mb-esp');
    expect(u.hostChosen).toBe(false);
  });

  test('a controller that takes no host board ignores the key', () => {
    const a = analyze('p=rgb5&x=8&n=500&c=big16&h=mb-gone');
    expect(a.missing).toEqual([]);
    expect(use(a, 'big16').host).toBeNull();
    expect(a.bom.lines.some((l) => l.key.startsWith('host:'))).toBe(false);
  });

  test('unbuffered outputs take the chosen board’s logic level', () => {
    // 3.3 V pins into a 5 V pixel: marginal
    const esp = analyze('p=rgb5&x=2&n=100&c=ad-duo2');
    expect(use(esp, 'ad-duo2').controller.dataVoltage).toBe(3.3);
    expect(esp.issues.find((i) => i.code === 'level-shift')?.severity).toBe('warning');
    // 5 V pins: nothing to shift
    const avr = analyze('p=rgb5&x=2&n=100&c=ad-duo2&h=mb-avr5');
    expect(use(avr, 'ad-duo2').controller.dataVoltage).toBe(5);
    expect(codes(avr)).not.toContain('level-shift');
    // A buffered adapter drives the line itself, whatever it sits on
    const buffered = analyze('p=rgb5&x=4&n=100&c=ad-shield4&h=mb-oldboard');
    expect(codes(buffered)).not.toContain('level-shift');
  });

  test('firmware is matched against the chosen board, not every board it fits', () => {
    const esp = analyze('p=rgb5&x=2&n=100&c=ad-duo2&g=espfw');
    expect(esp.sourceFit?.links).toEqual(['onboard']);
    const avr = analyze('p=rgb5&x=2&n=100&c=ad-duo2&h=mb-avr5&g=espfw');
    expect(avr.sourceFit?.links ?? []).not.toContain('onboard');
  });

  test('groups sharing a controller share its board, and hear about it once', () => {
    const a = analyze(
      'p=rgb5&x=2&n=100&c=ad-shield4&p=rgb5&x=2&n=100&c=ad-shield4&h=&h=mb-oldboard'
    );
    expect(a.controllers).toHaveLength(1);
    expect(a.controllers[0].host?.id).toBe('mb-oldboard');
    expect(a.groups.map((g) => g.controller?.hostName)).toEqual(['Old Board', 'Old Board']);
    const retired = a.issues.filter((i) => i.code === 'retired' && i.slot === 'host');
    expect(retired.map((i) => i.group)).toEqual([0]);
    expect(line(a, 'host:ad-shield4').qty).toBe(1);
  });
});

describe('host boards and license tiers in the BOM', () => {
  test('a cape brings its host board along', () => {
    const a = analyze('p=rgb12&x=4&n=100&c=cape');
    const host = line(a, 'host:cape');
    expect(host.name).toBe('PiBoard');
    expect(host.path).toBe('/microboards/pi');
    expect(host.totalUSD).toBe(35);
  });

  test('an adapter brings a host board that is still on sale, and names the others', () => {
    const a = analyze('p=rgb5&x=4&n=100&c=ad-shield4');
    const adapter = line(a, 'controller:ad-shield4');
    expect(adapter.category).toBe('Controller (adapter)');
    expect(adapter.path).toBe('/adapters/shield4');
    expect(adapter.totalUSD).toBe(12);
    const host = line(a, 'host:ad-shield4');
    expect(host.name).toBe('ESP Board');
    expect(host.totalUSD).toBe(10);
    expect(host.detail).toBe('Shield 4 plugs into it; also fits Old Board');
    expect(a.bom.totalUSD).toBeCloseTo(12 + 10 + 100 * 4 * 0.1, 6);
  });

  test('a buffered adapter needs no level shifter; an unbuffered one does', () => {
    const buffered = analyze('p=rgb5&x=4&n=100&c=ad-shield4');
    expect(codes(buffered)).not.toContain('level-shift');
    const bare = analyze('p=rgb5&x=2&n=100&c=ad-breakout2');
    expect(bare.issues.find((i) => i.code === 'level-shift')?.severity).toBe('warning');
    // Nothing recorded: no verdict either way
    const unknown = analyze('p=rgb5&x=2&n=100&c=ad-plain8');
    expect(codes(unknown)).not.toContain('level-shift');
  });

  test('an adapter says it needs its board, and too many strings need more of both', () => {
    const a = analyze('p=rgb5&x=6&n=100&c=ad-shield4');
    // ...and names the board the design sits on, not the maker's whole list
    expect(a.issues.find((i) => i.code === 'requires-host')?.message).toBe(
      'Shield 4 is an add-on for a dev board (ESP Board).'
    );
    expect(line(a, 'controller:ad-shield4').qty).toBe(2);
    expect(line(a, 'host:ad-shield4').qty).toBe(2);
  });

  test('firmware that runs on the host board runs on the adapter', () => {
    const a = analyze('p=rgb5&x=4&n=100&c=ad-shield4&g=espfw');
    expect(a.sourceFit?.links).toEqual(['onboard']);
    expect(codes(a)).not.toContain('source-protocol');
  });

  test('license tiers pick the cheapest one that covers the pixels', () => {
    expect(line(analyze('p=rgb5&x=4&n=200&c=licensed'), 'controller:licensed').totalUSD).toBe(299);
    const big = line(analyze('p=rgb5&x=8&n=400&c=licensed'), 'controller:licensed');
    expect(big.totalUSD).toBe(599);
    expect(big.priceNote).toContain('4096 pixels');
    const huge = line(analyze('p=rgb5&x=8&n=1000&c=licensed'), 'controller:licensed');
    expect(huge.priceNote).toContain("doesn't cover");
  });

  test('other currencies keep their published price beside the USD figure', () => {
    const eur = line(analyze('p=clk5&x=1&n=50&c=raw1'), 'controller:raw1');
    expect(eur.priceText).toBe('€20');
    expect(eur.unitUSD).toBeGreaterThan(20);
  });

  test('software with a price range adds a range to the total', () => {
    const a = analyze('p=rgb5&x=1&n=50&c=big16&g=player');
    const software = line(a, 'source:player');
    expect(software.totalUSD).toBe(0);
    expect(software.priceNote).toBe('Price is for Basic; Pro is $99');
    expect(a.bom.unpriced).toBe(0);
  });

  test('software without a published price is listed, not totalled', () => {
    const a = analyze('p=rgb5&x=1&n=50&c=big16&g=wordy');
    const software = line(a, 'source:wordy');
    expect(software.totalUSD).toBeNull();
    expect(software.priceText).toBeUndefined();
    expect(a.bom.unpriced).toBe(1);
  });
});

describe('price ranges in the BOM', () => {
  const a = analyze('p=range5&x=2&n=100&c=big16');
  const pixels = a.bom.lines.find((l) => l.key.startsWith('pixel:'))!;

  test('a part sold at a range gives a range, per unit and in total', () => {
    expect(pixels.unitUSD).toBe(0.1);
    expect(pixels.unitMaxUSD).toBe(0.25);
    expect(pixels.totalUSD).toBeCloseTo(20, 9);
    expect(pixels.totalMaxUSD).toBeCloseTo(50, 9);
  });

  test('the grand total spans the low and high ends', () => {
    // big16 is $280, a single figure
    expect(a.bom.totalUSD).toBeCloseTo(300, 9);
    expect(a.bom.totalMaxUSD).toBeCloseTo(330, 9);
    expect(bomSummary(a.bom)).toBe('$300.00–$330.00 for all 2 parts');
  });

  test('a design without ranges has equal ends', () => {
    const plain = analyze('p=rgb5&x=1&n=10&c=big16').bom;
    expect(plain.totalMaxUSD).toBe(plain.totalUSD);
    expect(plain.lines.every((l) => l.totalMaxUSD == null)).toBe(true);
  });

  test('exports carry the range', () => {
    const options = { title: 'T', origin: 'https://example.test', url: 'https://example.test/d' };
    expect(bomToMarkdown(a.bom, options)).toContain('| $0.10–$0.25 | $20.00–$50.00 |');
    expect(bomToText(a.bom, options)).toContain('200 × Range5 (Pixels) — $20.00–$50.00');
    const row = bomToCsv(a.bom, options).split('\r\n')[1];
    expect(row).toContain(',200,,0.1,0.25,20,50,');
  });
});

describe('BOM exports', () => {
  const a = analyze('p=rgb5&x=8&n=500&c=big16&k=pigtail&g=seq&t=Test+rig');
  const options = {
    title: 'Test rig',
    origin: 'https://example.test',
    url: 'https://example.test/designer?p=rgb5',
  };

  test('summary says how complete the total is', () => {
    expect(bomSummary(a.bom)).toBe('$520.00 for 3 of 4 parts (1 has no recorded price)');
    expect(bomSummary(analyze('p=bare&x=1&n=10&c=').bom)).toBe(
      'No prices recorded for these parts'
    );
    expect(bomSummary(analyze('p=rgb5&x=1&n=10&c=big16').bom)).toBe('$281.00 for all 2 parts');
  });

  test('Markdown', () => {
    const md = bomToMarkdown(a.bom, options);
    expect(md).toContain('# Test rig — bill of materials');
    expect(md).toContain(
      '| 4,000 | [RGB5](https://example.test/pixels/rgb5) — 8 × 500 | Pixels | $0.06 | $240.00 |'
    );
    expect(md).toContain('| 8 pairs | [Pigtail](https://example.test/connectors/pigtail)');
    expect(md).toContain('**Estimated total: $520.00 for 3 of 4 parts');
    expect(md).toContain('Also needed');
    expect(md).toContain('5 A fuse and holder, rated for at least');
    expect(md.trimEnd().endsWith('Design: https://example.test/designer?p=rgb5')).toBe(true);
  });

  test('CSV quotes what needs quoting and keeps numbers numeric', () => {
    const csv = bomToCsv(a.bom, options);
    const rows = csv.trimEnd().split('\r\n');
    expect(rows[0]).toBe(
      '\uFEFFSection,Category,Part,Detail,Qty,Unit,Unit price (USD),Unit price high (USD),Total (USD),Total high (USD),Price as published,Price note,Link'
    );
    expect(rows).toHaveLength(a.bom.lines.length + 1);
    expect(rows[1]).toContain('Part,Pixels,RGB5,8 × 500,4000,,0.06,,240,,');
    expect(rows[1]).toContain(
      '"LCSC price for the bare LED at 1,000+; strips, strings, and modules cost more"'
    );
    expect(rows[1].endsWith('https://example.test/pixels/rgb5')).toBe(true);
  });

  test('plain text', () => {
    const text = bomToText(a.bom, options);
    expect(text).toContain('4,000 × RGB5 (Pixels) — $240.00');
    expect(text).toContain('8 pairs × Pigtail (Connector) — no price recorded');
    expect(text).toContain('1 × Sequencer (Pattern software) — Free');
    expect(text).toContain('Also needed:');
  });
});
