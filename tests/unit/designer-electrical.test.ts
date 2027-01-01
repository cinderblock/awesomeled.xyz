import { describe, expect, test } from 'bun:test';
import {
  buildPixelOption,
  busiestFeedAmps,
  channelsPerPixel,
  circuitsFor,
  copperOhmsPerMeter,
  effectiveVoltage,
  fuseFor,
  gaugeAmps,
  mainsAmps,
  maxFps,
  maxPixelsForFps,
  pixelMaxAmps,
  pixelMaxWatts,
  planGroup,
  planString,
  planSupply,
  planSystem,
  powerWarning,
  STRIP_DROP_FRACTION,
  STRIP_OHMS_PER_METER,
  stripDropVolts,
  universesFor,
  wholeStringSupplies,
  wireFor,
  WIRE_DROP_FRACTION,
  WIRE_GAUGES,
  type PowerSettings,
} from '../../app/lib/designer';
import { entry, fixtureIndex, must } from './fixtures';

const index = fixtureIndex();
const rgb5 = must(index.pixels, 'rgb5'); // 3 × 20 mA at 5 V = 60 mA, 0.3 W
const rgb12 = must(index.pixels, 'rgb12'); // 3 × 10 mA at 12 V = 30 mA, 0.36 W
const full: PowerSettings = { brightness: 100, feedAmps: 4, wireMeters: 2 };

describe('fuses', () => {
  test('the next standard size above 125% of the load', () => {
    expect(fuseFor(4)).toBe(5);
    expect(fuseFor(1.5)).toBe(2);
    expect(fuseFor(0.5)).toBe(1);
    expect(fuseFor(6)).toBe(7.5);
    expect(fuseFor(8)).toBe(10);
    expect(fuseFor(30)).toBe(40);
  });

  test('nothing sensible beyond the largest blade fuse', () => {
    expect(fuseFor(40)).toBeNull();
  });

  test('a fuse series offers only its own ratings', () => {
    const series = [3, 5, 10, 15];
    expect(fuseFor(4, series)).toBe(5);
    expect(fuseFor(5, series)).toBe(10); // 6.25 A needed; the series has no 7.5 A
    expect(fuseFor(2, series)).toBe(3);
    expect(fuseFor(13, series)).toBeNull();
  });
});

describe('wire gauge', () => {
  test('a short low-current feed is limited by the fuse it must outlast', () => {
    const wire = wireFor(1, 2, 12, 1);
    expect(wire.awg).toBe(22);
    expect(wire.ok).toBe(true);
    expect(wire.limitedBy).toBe('ampacity');
  });

  test('5 V feeds are limited by voltage drop', () => {
    // 4 A over 2 m (4 m round trip) on 5 V: 5% is 0.25 V
    const wire = wireFor(4, 5, 5, 2);
    expect(wire.limitedBy).toBe('voltage drop');
    expect(wire.dropVolts).toBeLessThanOrEqual(5 * WIRE_DROP_FRACTION + 1e-9);
    expect(wire.awg).toBe(16); // 4 A × 0.01317 Ω/m × 4 m = 0.21 V
    expect(wire.dropVolts).toBeCloseTo(0.2107, 3);
  });

  test('the same feed on 12 V gets by with thinner wire', () => {
    expect(wireFor(4, 5, 12, 2).awg).toBe(20);
  });

  test('longer runs need heavier wire', () => {
    const short = wireFor(4, 5, 5, 1).awg;
    const long = wireFor(4, 5, 5, 6).awg;
    expect(long).toBeLessThan(short); // a lower AWG number is thicker
  });

  test('reports when nothing in the table is enough', () => {
    const wire = wireFor(10, 15, 5, 30);
    expect(wire.ok).toBe(false);
    expect(wire.awg).toBe(8);
    expect(wire.dropFraction).toBeGreaterThan(WIRE_DROP_FRACTION);
  });

  test('the bare-gauge table matches copper at each gauge', () => {
    for (const row of WIRE_GAUGES) {
      expect(copperOhmsPerMeter(row.awg) / row.ohmsPerMeter).toBeCloseTo(1, 2);
      expect(gaugeAmps(row.awg)).toBe(row.amps);
    }
    expect(gaugeAmps(15)).toBeNull();
  });

  test('a table of real wires is used in place of the bare gauges', () => {
    const table = [
      { awg: 18, ohmsPerMeter: 0.021, amps: 10, wireId: 'thin' },
      { awg: 14, ohmsPerMeter: 0.0083, amps: 15, wireId: 'thick' },
    ];
    // rated for the fuse, and short enough: the thin wire
    expect(wireFor(4, 5, 12, 2, table)).toMatchObject({
      awg: 18,
      wireId: 'thin',
      ratedAmps: 10,
      ok: true,
      limitedBy: 'ampacity',
    });
    // 5 V over 2 m loses too much in the thin wire
    expect(wireFor(4, 5, 5, 2, table)).toMatchObject({
      wireId: 'thick',
      ok: true,
      limitedBy: 'voltage drop',
    });
    // a 15 A fuse rules the thin wire out
    expect(wireFor(10, 15, 12, 1, table)).toMatchObject({ wireId: 'thick', limitedBy: 'ampacity' });
    // nothing in the table carries a 20 A fuse
    expect(wireFor(15, 20, 12, 1, table)).toMatchObject({ wireId: 'thick', ok: false });
    // a bare gauge has no wire id
    expect(wireFor(4, 5, 12, 2).wireId).toBeUndefined();
  });

  test('the plan sizes feeds from the fuse ratings and wires it is given', () => {
    // 100 pixels at 60 mA: 6 A, in two feeds of 3 A
    const plan = planString(100, 1, 0.06, 5, {
      ...full,
      fuseSizes: [10, 20],
      wires: [{ awg: 12, ohmsPerMeter: 0.0052, amps: 25, wireId: 'pair12' }],
    });
    expect(plan.fuseAmps).toBe(10);
    expect(plan.wire).toMatchObject({ awg: 12, wireId: 'pair12', ok: true });
  });
});

describe('string power and injection', () => {
  test('a short string is fed from one end', () => {
    const s = planString(50, 1, 0.06, 5, full); // 3 A
    expect(s.maxAmps).toBeCloseTo(3, 9);
    expect(s.feeds).toBe(1);
    expect(s.feedAmps).toBeCloseTo(3, 9);
    expect(s.spacing).toBe(50);
    expect(s.fuseAmps).toBe(4);
  });

  test('exactly at the feed limit is still one feed', () => {
    const s = planString(200, 1, 0.02, 5, full); // 4.0 A
    expect(s.feeds).toBe(1);
  });

  test('long strings get more feeds, each under the limit', () => {
    const s = planString(500, 8, 0.06, 5, full); // 30 A
    expect(s.maxAmps).toBeCloseTo(30, 9);
    // Eight sections of 3.75 A between nine feeds; the two end feeds carry half
    expect(s.feeds).toBe(9);
    expect(s.feedAmps).toBeCloseTo(3.75, 9);
    expect(s.feedAmps).toBeLessThanOrEqual(full.feedAmps);
    expect(s.spacing).toBe(63);
    expect(s.fuseAmps).toBe(5);
    expect(s.count).toBe(8);
  });

  test('two feeds, one at each end, share a string equally', () => {
    const s = planString(150, 1, 0.0495, 5, full); // 7.4 A
    expect(s.feeds).toBe(2);
    expect(s.feedAmps).toBeCloseTo(7.425 / 2, 9);
    expect(s.spacing).toBe(150);
  });

  test('no feed carries more than planned when the strip’s copper joins them', () => {
    // Between two feeds held at the same voltage, a pixel's current splits by distance
    for (const pixels of [90, 300, 437, 600]) {
      const amps = 0.0495;
      const s = planString(pixels, 1, amps, 5, full);
      const at = Array.from({ length: s.feeds }, (_, i) =>
        s.feeds === 1 ? 0 : Math.round((i * (pixels - 1)) / (s.feeds - 1))
      );
      const carried = at.map(() => 0);
      for (let p = 0; p < pixels; p++) {
        const right = at.findIndex((f) => f >= p);
        if (right < 0) carried[at.length - 1] += amps;
        else if (at[right] === p || right === 0) carried[right] += amps;
        else {
          const share = (p - at[right - 1]) / (at[right] - at[right - 1]);
          carried[right] += amps * share;
          carried[right - 1] += amps * (1 - share);
        }
      }
      expect(carried.reduce((a, b) => a + b, 0)).toBeCloseTo(s.designAmps, 6);
      // One pixel of slack, for feeds that fall between two
      expect(Math.max(...carried)).toBeLessThanOrEqual(s.feedAmps + amps);
      expect(s.feedAmps).toBeLessThanOrEqual(full.feedAmps);
    }
  });

  test('designing for lower brightness cuts feeds, but never the maximum', () => {
    const dim = planString(500, 1, 0.06, 5, { ...full, brightness: 30 });
    expect(dim.maxAmps).toBeCloseTo(30, 9);
    expect(dim.designAmps).toBeCloseTo(9, 9);
    expect(dim.feeds).toBe(4);
  });

  test('a higher feed limit means fewer feeds', () => {
    expect(planString(500, 1, 0.06, 5, { ...full, feedAmps: 10 }).feeds).toBe(4);
  });
});

describe('the voltage a strip loses in its own copper', () => {
  /** Volts at every pixel of a strip whose feeds all sit at 0 V, solved pixel by pixel */
  function ladder(pixels: number, perMeter: number, amps: number, feeds: number): number[] {
    const ohms = STRIP_OHMS_PER_METER / perMeter;
    const at = new Set(
      Array.from({ length: feeds }, (_, i) =>
        feeds === 1 ? 0 : Math.round((i * (pixels - 1)) / (feeds - 1))
      )
    );
    // Thomas algorithm on: 2·v[i] − v[i−1] − v[i+1] = −amps·ohms, and v = 0 at a feed
    const c: number[] = [];
    const d: number[] = [];
    for (let i = 0; i < pixels; i++) {
      const fixed = at.has(i);
      const last = i === pixels - 1;
      const below = fixed || i === 0 ? 0 : -1;
      const diagonal = fixed || last ? 1 : 2;
      const above = fixed || last ? 0 : -1;
      const pivot = diagonal - below * (c[i - 1] ?? 0);
      c.push(above / pivot);
      d.push(((fixed ? 0 : -amps * ohms) - below * (d[i - 1] ?? 0)) / pivot);
    }
    const volts = Array<number>(pixels).fill(0);
    for (let i = pixels - 1; i >= 0; i--) volts[i] = d[i] - c[i] * (volts[i + 1] ?? 0);
    return volts;
  }

  test('matches a pixel-by-pixel model of the strip', () => {
    for (const feeds of [1, 2, 3, 6]) {
      const worst = Math.max(...ladder(601, 60, 0.02, feeds).map((v) => -v));
      const planned = stripDropVolts(601 * 0.02, 601 / 60, feeds);
      expect(planned / worst).toBeCloseTo(1, 1);
    }
  });

  test('is in the range of Pololu’s measured strips', () => {
    // [meters, amps, volts lost], fed from one end at full white
    for (const [meters, amps, volts] of [
      [0.5, 3.3, 0.2],
      [1, 1.5, 0.2],
      [1, 3.0, 0.6],
      [2, 2.9, 0.8],
      [2, 4.7, 1.4],
    ]) {
      const planned = stripDropVolts(amps, meters, 1);
      expect(planned).toBeGreaterThan(volts * 0.7);
      expect(planned).toBeLessThan(volts * 1.3);
    }
  });

  test('isn’t counted until the pixels per meter are given', () => {
    const s = planString(300, 1, 0.0495, 5, { ...full, brightness: 25 }); // 3.7 A
    expect(s.feeds).toBe(1);
    expect(s.strip).toBeNull();
  });

  test('a dim strip that one feed could carry gets the feeds its copper needs', () => {
    const s = planString(300, 1, 0.0495, 5, { ...full, brightness: 25 }, 60);
    // 3.7 A over 5 m: 2.8 V lost from one end, 0.7 V from both, 0.17 V with one in the middle
    expect(s.strip?.meters).toBe(5);
    expect(stripDropVolts(s.designAmps, 5, 1)).toBeCloseTo(2.784, 3);
    expect(stripDropVolts(s.designAmps, 5, 2)).toBeCloseTo(0.696, 3);
    expect(s.feeds).toBe(3);
    expect(s.strip?.limits).toBe(true);
    expect(s.strip?.dropVolts).toBeCloseTo(0.174, 3);
    expect(s.feedAmps).toBeCloseTo(s.designAmps / 2, 9);
  });

  test('a bright strip is limited by current, as without it', () => {
    const plain = planString(300, 1, 0.06, 5, full);
    const strip = planString(300, 1, 0.06, 5, full, 60);
    expect(strip.feeds).toBe(plain.feeds);
    expect(strip.strip?.limits).toBe(false);
    expect(strip.strip?.dropFraction).toBeLessThan(STRIP_DROP_FRACTION);
  });

  test('stays within its share of the rail with the fewest feeds that do', () => {
    for (const voltage of [5, 12, 24]) {
      for (const perMeter of [10, 30, 60, 144]) {
        for (const brightness of [5, 20, 60, 100]) {
          for (const pixels of [20, 150, 700, 3000]) {
            const s = planString(pixels, 1, 0.05, voltage, { ...full, brightness }, perMeter);
            const budget = voltage * STRIP_DROP_FRACTION + 1e-6;
            expect(s.strip?.dropVolts).toBeLessThanOrEqual(budget);
            expect(s.feedAmps).toBeLessThanOrEqual(full.feedAmps + 1e-9);
            if (s.strip?.limits) {
              const fewer = stripDropVolts(s.designAmps, pixels / perMeter, s.feeds - 1);
              expect(fewer).toBeGreaterThan(budget - 1e-5);
            }
          }
        }
      }
    }
  });
});

describe('group power', () => {
  test('uniform layout', () => {
    const g = planGroup(rgb5, { strings: 8, perString: 500 }, 5, full);
    expect(g.pixels).toBe(4000);
    expect(g.pixelMaxWatts).toBeCloseTo(0.3, 9);
    expect(g.maxWatts).toBeCloseTo(1200, 6);
    expect(g.designWatts).toBeCloseTo(1200, 6);
    expect(g.designAmps).toBeCloseTo(240, 6);
    expect(g.idleWatts).toBeCloseTo(20, 6); // 1 mA × 5 V × 4000
    expect(g.strings).toHaveLength(1);
    expect(g.totalFeeds).toBe(72);
  });

  test('varied lengths are planned per distinct length, longest first', () => {
    const g = planGroup(
      rgb5,
      { strings: 4, perString: 200, lengths: [150, 200, 80, 150] },
      5,
      full
    );
    expect(g.strings.map((s) => [s.pixels, s.count])).toEqual([
      [200, 1],
      [150, 2],
      [80, 1],
    ]);
    expect(g.longest.pixels).toBe(200);
    // 12 A -> 4 feeds; 9 A -> 4 feeds each; 4.8 A -> 2 feeds
    expect(g.totalFeeds).toBe(4 + 4 * 2 + 2);
  });

  test('the busiest feed can be on a shorter string', () => {
    // 4.2 A splits between two feeds; 3.6 A stays in one
    const g = planGroup(rgb5, { strings: 2, perString: 70, lengths: [70, 60] }, 5, full);
    expect(g.longest.feedAmps).toBeCloseTo(2.1, 9);
    expect(busiestFeedAmps(g)).toBeCloseTo(3.6, 9);
  });

  test('a maker’s wattage holds on every rail; a channel current does too, as current', () => {
    const watts = buildPixelOption(
      entry('w', {
        color: { order: 'RGB' },
        electrical: { led_voltage: '24-48V', wattage: '2.4W' },
      })
    );
    expect(pixelMaxAmps(watts, 24)).toBeCloseTo(0.1, 9);
    expect(pixelMaxAmps(watts, 48)).toBeCloseTo(0.05, 9);
    expect(pixelMaxWatts(watts, 48)).toBeCloseTo(2.4, 9);
    expect(planGroup(watts, { strings: 1, perString: 100 }, 48, full).maxWatts).toBeCloseTo(240, 6);
    // Constant-current channels: the rail's extra volts are spent as heat
    const amps = must(index.pixels, 'ic-ic12');
    expect(pixelMaxAmps(amps, 5)).toBeCloseTo(pixelMaxAmps(amps, 12), 9);
  });

  test('idle draw is unknown without a quiescent current', () => {
    expect(planGroup(rgb12, { strings: 1, perString: 100 }, 12, full).idleWatts).toBeNull();
  });

  test('brightness scales the design load only', () => {
    const g = planGroup(rgb5, { strings: 1, perString: 1000 }, 5, { ...full, brightness: 25 });
    expect(g.maxWatts).toBeCloseTo(300, 6);
    expect(g.designWatts).toBeCloseTo(75, 6);
  });
});

describe('supplies', () => {
  test('sized so the load is at most 80% of the rating', () => {
    expect(planSupply(100, 12)).toEqual({ count: 1, watts: 150 }); // needs 125 W
    expect(planSupply(16, 5)).toEqual({ count: 1, watts: 25 }); // needs 20 W
    expect(planSupply(240, 5)).toEqual({ count: 1, watts: 300 });
  });

  test('big 5 V loads are split: one supply stays under about 60 A', () => {
    // 1200 W -> 1500 W of capacity -> 5 × 300 W
    expect(planSupply(1200, 5)).toEqual({ count: 5, watts: 300 });
    // 333 W -> 416 W -> 2 × 250 W
    expect(planSupply(333, 5)).toEqual({ count: 2, watts: 250 });
  });

  test('whole strings per supply: the largest first, at 80% of the rating', () => {
    // 300 W supplies take 240 W each
    expect(wholeStringSupplies([{ watts: 60, count: 8 }], 300)).toBe(2);
    // 150 W strings leave 90 W unused in each
    expect(wholeStringSupplies([{ watts: 150, count: 8 }], 300)).toBe(8);
    // ...which shorter strings can fill
    expect(
      wholeStringSupplies(
        [
          { watts: 90, count: 2 },
          { watts: 150, count: 2 },
        ],
        300
      )
    ).toBe(2);
    // One string is more than a supply can run
    expect(wholeStringSupplies([{ watts: 300, count: 1 }], 300)).toBeNull();
    expect(wholeStringSupplies([], 300)).toBe(0);
  });

  test('household circuits run at 80% of the breaker', () => {
    expect(circuitsFor(12, 15)).toBe(1);
    expect(circuitsFor(12.1, 15)).toBe(2);
    expect(circuitsFor(16, 20)).toBe(1);
    expect(circuitsFor(16.1, 20)).toBe(2);
  });

  test('current from the wall depends on power-factor correction', () => {
    const plain = { watts: 300, efficiency: 0.8, pfc: false, inputAmps: 6.8, mainsOnly: null };
    // The maker's full-load figure, scaled to the load: 1,200 W is four full units
    expect(mainsAmps(1200, plain)).toBeCloseTo(27.2, 9);
    // Without that figure, twice what the watts suggest
    expect(mainsAmps(1200, { ...plain, inputAmps: null })).toBeCloseTo(25, 9);
    // One that runs on 230 V only states its current there, which says nothing about 120 V
    expect(mainsAmps(1200, { ...plain, mainsOnly: 230 })).toBeCloseTo(25, 9);
    // With correction the watts decide, not the maker's worst case
    expect(mainsAmps(1200, { ...plain, pfc: true })).toBeCloseTo(1200 / 0.8 / 0.95 / 120, 9);
    // No supply chosen: 85% efficient and uncorrected
    expect(mainsAmps(1200, null)).toBeCloseTo(1200 / 0.85 / 0.5 / 120, 9);
  });

  test('higher rails carry more per supply', () => {
    expect(planSupply(1200, 12)).toEqual({ count: 3, watts: 500 });
    expect(planSupply(400, 12)).toEqual({ count: 1, watts: 500 });
  });
});

describe('system power', () => {
  test('one rail per voltage, in ascending order', () => {
    const power = planSystem([
      planGroup(rgb12, { strings: 2, perString: 100 }, 12, full),
      planGroup(rgb5, { strings: 1, perString: 100 }, 5, full),
      null,
    ]);
    expect(power.rails.map((r) => r.voltage)).toEqual([5, 12]);
    expect(power.rails[0].groups).toEqual([1]);
    expect(power.rails[1].groups).toEqual([0]);
    expect(power.rails[1].maxWatts).toBeCloseTo(72, 6);
    expect(power.pixels).toBe(300);
    expect(power.maxWatts).toBeCloseTo(102, 6);
    expect(power.idleComplete).toBe(false);
  });

  test('groups on the same rail add up', () => {
    const power = planSystem([
      planGroup(rgb5, { strings: 1, perString: 100 }, 5, full),
      planGroup(rgb5, { strings: 1, perString: 300 }, 5, full),
    ]);
    expect(power.rails).toHaveLength(1);
    expect(power.rails[0].maxWatts).toBeCloseTo(120, 6);
    expect(power.rails[0].designAmps).toBeCloseTo(24, 6);
    expect(power.rails[0].supply).toEqual({ count: 1, watts: 150 });
    expect(power.rails[0].strings.map((s) => [Math.round(s.watts), s.count])).toEqual([
      [30, 1],
      [90, 1],
    ]);
    expect(power.idleComplete).toBe(true);
  });

  test('warnings come from the full-white maximum, not the brightness limit', () => {
    const dim = { ...full, brightness: 10 };
    const power = planSystem([planGroup(rgb5, { strings: 1, perString: 1000 }, 5, dim)]);
    expect(power.designWatts).toBeCloseTo(30, 6);
    expect(power.maxWatts).toBeCloseTo(300, 6);
    expect(power.warning).toBe('strong');
  });

  test('about 20 W is advisory, about 200 W is strong', () => {
    expect(powerWarning(19.9)).toBe('none');
    expect(powerWarning(20)).toBe('none');
    expect(powerWarning(20.1)).toBe('advisory');
    expect(powerWarning(200)).toBe('advisory');
    expect(powerWarning(200.1)).toBe('strong');
  });

  test('an empty design draws nothing', () => {
    const power = planSystem([null]);
    expect(power.rails).toEqual([]);
    expect(power.maxWatts).toBe(0);
    expect(power.warning).toBe('none');
  });
});

describe('voltage a group runs at', () => {
  test("a chosen voltage is honoured only when it is one of the pixel's choices", () => {
    const ic = must(index.pixels, 'ic-ic12'); // 5 or 12 V, default 12
    expect(effectiveVoltage(ic, null)).toBe(12);
    expect(effectiveVoltage(ic, 5)).toBe(5);
    expect(effectiveVoltage(ic, 24)).toBe(12);
    expect(effectiveVoltage(rgb5, 12)).toBe(5);
  });

  test('falls back to 5 V when nothing is known', () => {
    expect(effectiveVoltage(null, null)).toBe(5);
    expect(effectiveVoltage(must(index.pixels, 'bare'), null)).toBe(5);
  });
});

describe('refresh rate and network size', () => {
  test('fps = bitrate ÷ (bits per pixel × pixels per string)', () => {
    expect(maxFps(rgb5, 500)).toBeCloseTo(800000 / (24 * 500), 6); // 66.7
    expect(maxFps(rgb5, 2000)).toBeCloseTo(16.67, 2);
    expect(maxFps(must(index.pixels, 'bare'), 500)).toBeNull();
  });

  test('the longest string that still reaches a target', () => {
    expect(maxPixelsForFps(rgb5, 30)).toBe(1111);
    expect(maxPixelsForFps(rgb5, 60)).toBe(555);
    expect(maxPixelsForFps(must(index.pixels, 'bare'), 30)).toBeNull();
  });

  test('channels per pixel count colour depth', () => {
    expect(channelsPerPixel(rgb5)).toBe(3);
    expect(channelsPerPixel(must(index.pixels, 'rgbw5'))).toBe(4);
    expect(channelsPerPixel(must(index.pixels, 'deep5'))).toBe(6);
  });

  test('universes hold whole pixels', () => {
    expect(universesFor(rgb5, 170)).toBe(1);
    expect(universesFor(rgb5, 171)).toBe(2);
    expect(universesFor(rgb5, 4000)).toBe(24);
    expect(universesFor(must(index.pixels, 'rgbw5'), 128)).toBe(1);
    expect(universesFor(must(index.pixels, 'rgbw5'), 129)).toBe(2);
  });
});
