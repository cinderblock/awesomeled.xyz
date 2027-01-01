import { describe, expect, test } from 'bun:test';
import {
  analyzeDesign,
  copperOhmsPerMeter,
  feedNeeds,
  fuseRows,
  holderRows,
  holderUnits,
  parseDesign,
  pickFuse,
  pickHolder,
  pickSupply,
  powerPartIssues,
  supplyRows,
  wirePurchase,
  wireRated,
  wireRow,
  wireRows,
  wireTable,
  type Analysis,
  type BomLine,
  type HolderNeed,
  type PowerDemand,
} from '../../app/lib/designer';
import { fixtureIndex, must, powerIndex } from './fixtures';

const index = powerIndex();
// The lists the analysis ranks: the same objects the index looks up
const catalog = {
  supplies: [...index.supplies.values()],
  fuses: [...index.fuses.values()],
  holders: [...index.holders.values()],
  wires: [...index.wires.values()],
};
const analyze = (query: string): Analysis =>
  analyzeDesign(parseDesign(new URLSearchParams(query)), index);
const codes = (a: Analysis) => a.issues.map((i) => i.code);
const issue = (a: Analysis, code: string) => {
  const hit = a.issues.find((i) => i.code === code);
  if (!hit) throw new Error(`no "${code}" issue in ${codes(a).join(', ')}`);
  return hit;
};
const line = (a: Analysis, key: string): BomLine => {
  const hit = a.bom.lines.find((l) => l.key === key);
  if (!hit) throw new Error(`no BOM line "${key}" in ${a.bom.lines.map((l) => l.key).join(', ')}`);
  return hit;
};
const demand = (over: Partial<PowerDemand> = {}): PowerDemand => ({
  maxVoltage: 5,
  maxFeedAmps: 4,
  feeds: 10,
  wireMeters: 2,
  outdoor: false,
  ...over,
});
const ids = <T extends { id: string }>(list: T[]) => list.map((item) => item.id);

describe('supplies for a rail', () => {
  const rows = (designWatts: number, voltage = 5, outdoor = false) =>
    supplyRows({ voltage, designWatts }, catalog.supplies, outdoor);
  const order = (designWatts: number, voltage = 5, outdoor = false) =>
    rows(designWatts, voltage, outdoor).map((r) => r.supply.id);

  test('only supplies at the rail voltage are offered', () => {
    expect(order(12).sort()).toEqual(['box5-300', 'box5-50', 'box5-500', 'brick5', 'sealed5-300']);
    expect(order(12, 9)).toEqual([]);
  });

  test('a plug-in adapter comes first where one unit covers the load', () => {
    // 12 W takes 15 W of supply: the 20 W brick does it, though the 50 W box is cheaper
    expect(order(12)).toEqual(['brick5', 'box5-50', 'box5-300', 'sealed5-300', 'box5-500']);
    // 30 W takes 37.5 W: two bricks, or one box
    expect(order(30)[0]).toBe('box5-50');
  });

  test('units keep the load at 80% of the rating, and fewer units win', () => {
    const top = rows(1200)[0];
    expect(top.supply.id).toBe('box5-300');
    expect(top.count).toBe(5); // 1500 W of supply
    expect(top.cost?.totalUSD).toBe(200);
    // exactly at the limit is enough
    expect(rows(240).find((r) => r.supply.id === 'box5-300')?.count).toBe(1);
    expect(rows(241).find((r) => r.supply.id === 'box5-300')?.count).toBe(2);
  });

  test('a supply over 60 A goes last, however few units it takes', () => {
    const list = rows(1200);
    const big = list[list.length - 1];
    expect(big.supply.id).toBe('box5-500');
    expect(big.count).toBe(3);
    expect(big.overCurrent).toBe(true);
  });

  test('outdoors a sealed supply comes first', () => {
    expect(order(1200, 5, true)[0]).toBe('sealed5-300');
    expect(rows(1200, 5, true).find((r) => r.supply.id === 'box5-300')?.suitsSite).toBe(false);
    expect(rows(1200).every((r) => r.suitsSite)).toBe(true);
  });

  test('a discontinued supply goes last, however cheap', () => {
    expect(order(100, 12)).toEqual(['box12-150', 'old12-150']);
  });

  test('a supply for one kind of mains goes behind those that run on both', () => {
    const cheap = {
      ...must(index.supplies, 'box12-150'),
      id: 'one-mains',
      mainsOnly: 230 as const,
      price: must(index.supplies, 'old12-150').price,
    };
    const list = supplyRows({ voltage: 12, designWatts: 100 }, [cheap, ...catalog.supplies], false);
    expect(list.map((r) => r.supply.id)).toEqual(['box12-150', 'one-mains', 'old12-150']);
  });

  test('the designer takes the first row unless the builder chose', () => {
    const rail = { voltage: 5, designWatts: 1200 };
    const auto = pickSupply(rail, catalog.supplies, null, false);
    expect(auto.supply?.id).toBe('box5-300');
    expect(auto.chosen).toBe(false);
    const chosen = pickSupply(rail, catalog.supplies, must(index.supplies, 'box5-500'), false);
    expect(chosen.supply?.id).toBe('box5-500');
    expect(chosen.chosen).toBe(true);
    expect(chosen.count).toBe(3);
    expect(chosen.cost?.totalUSD).toBe(180);
  });

  test('a rail the database has no supply for gets none', () => {
    const none = pickSupply({ voltage: 9, designWatts: 50 }, catalog.supplies, null, false);
    expect(none.supply).toBeNull();
    expect(none.count).toBe(0);
    // a chosen supply of another voltage is not this rail's
    const wrong = pickSupply(
      { voltage: 5, designWatts: 50 },
      catalog.supplies,
      must(index.supplies, 'box12-150'),
      false
    );
    expect(wrong.chosen).toBe(false);
    expect(wrong.supply?.voltage).toBe(5);
  });
});

describe('fuse series', () => {
  const order = (over: Partial<PowerDemand> = {}) =>
    fuseRows(demand(over), catalog.fuses, catalog.holders).map((r) => r.fuse.id);

  test('the common blade size first, the cheaper series first, one with no holder last', () => {
    expect(order()).toEqual(['ato-cheap', 'ato-dear', 'mini', 'lp58']);
    expect(pickFuse(demand(), catalog.fuses, catalog.holders)?.id).toBe('ato-cheap');
  });

  test('a rail above a series’ voltage rating rules it out', () => {
    const rows = fuseRows(demand({ maxVoltage: 48 }), catalog.fuses, catalog.holders);
    expect(rows[0].fuse.id).toBe('lp58');
    expect(rows.filter((r) => r.voltageOk === false).map((r) => r.fuse.id)).toEqual([
      'ato-cheap',
      'ato-dear',
      'mini',
    ]);
    expect(pickFuse(demand({ maxVoltage: 48 }), catalog.fuses, catalog.holders)?.id).toBe('lp58');
  });

  test('a series has to come in a rating large enough for the largest feed', () => {
    // 30 A needs a 37.5 A fuse: only the ATO series reach 40 A
    const rows = fuseRows(demand({ maxFeedAmps: 30 }), catalog.fuses, catalog.holders);
    expect(rows.filter((r) => r.covers).map((r) => r.fuse.id)).toEqual(['ato-cheap', 'ato-dear']);
    // …and at 48 V nothing both covers it and is rated for the rail
    expect(
      pickFuse(demand({ maxVoltage: 48, maxFeedAmps: 30 }), catalog.fuses, catalog.holders)
    ).toBeNull();
  });

  test('a bolt-down fuse waits for a feed the blades cannot carry, however cheap it is', () => {
    const bolt = {
      ...must(index.fuses, 'ato-cheap'),
      id: 'midi',
      fuseType: 'MIDI',
      ratings: [30, 60, 100],
    };
    const holder = { ...catalog.holders[0], id: 'midi-holder', fuseType: 'MIDI' };
    const pick = (maxFeedAmps: number) =>
      pickFuse(demand({ maxFeedAmps }), [bolt, ...catalog.fuses], [holder, ...catalog.holders])?.id;
    expect(pick(4)).toBe('ato-cheap');
    expect(pick(50)).toBe('midi');
  });
});

describe('fuse holders and blocks', () => {
  const need = (over: Partial<HolderNeed> = {}): HolderNeed => ({
    fuseType: 'ATO',
    largestFuse: 5,
    maxVoltage: 5,
    outdoor: false,
    rails: [{ feeds: 64, amps: 240, supplies: 5 }],
    ...over,
  });
  const block = must(index.holders, 'block12');
  const inline = must(index.holders, 'inline20');

  test('a holder takes one feed; a block is counted by positions, total current and supplies', () => {
    expect(holderUnits(inline, [{ feeds: 64, amps: 240, supplies: 5 }])).toBe(64);
    expect(holderUnits(block, [{ feeds: 64, amps: 240, supplies: 5 }])).toBe(6); // 64 ÷ 12
    expect(holderUnits(block, [{ feeds: 4, amps: 250, supplies: 1 }])).toBe(3); // 250 A ÷ 100 A
    expect(holderUnits(block, [{ feeds: 2, amps: 8, supplies: 2 }])).toBe(2); // one per supply
    // rails never share a block
    expect(
      holderUnits(block, [
        { feeds: 2, amps: 8, supplies: 1 },
        { feeds: 3, amps: 9, supplies: 1 },
      ])
    ).toBe(2);
  });

  test('the cheapest for the whole design that takes the fuses comes first', () => {
    const rows = holderRows(need(), catalog.holders);
    expect(rows.map((r) => r.holder.id)).toEqual([
      'block12',
      'inline20',
      'inline30',
      'mini-inline',
    ]);
    expect(rows[0].cost?.totalUSD).toBe(144);
    expect(rows[3].typeOk).toBe(false);
    const few = holderRows(need({ rails: [{ feeds: 3, amps: 12, supplies: 1 }] }), catalog.holders);
    expect(few[0].holder.id).toBe('inline20'); // 3 × $3 beats one $24 block
    expect(pickHolder(need(), catalog.holders)?.units).toBe(6);
  });

  test('a holder too light for the largest fuse drops behind those that carry it', () => {
    const rows = holderRows(need({ largestFuse: 25 }), catalog.holders);
    const light = rows.find((r) => r.holder.id === 'inline20')!;
    expect(light.ampsOk).toBe(false);
    expect(rows.indexOf(light)).toBeGreaterThan(rows.findIndex((r) => r.holder.id === 'inline30'));
  });

  test('outdoors a sealed holder comes first', () => {
    expect(holderRows(need({ outdoor: true }), catalog.holders)[0].holder.id).toBe('inline20');
  });

  test('nothing is chosen for a fuse size or rail the database has no holder for', () => {
    expect(pickHolder(need({ fuseType: 'Maxi' }), catalog.holders)).toBeNull();
    expect(pickHolder(need({ maxVoltage: 48 }), catalog.holders)).toBeNull();
    // with no series chosen there is no size to match
    expect(holderRows(need({ fuseType: null }), catalog.holders)[0].typeOk).toBeNull();
  });
});

describe('wire', () => {
  const wire = (id: string) => must(index.wires, id);
  const tableIds = (over: Partial<PowerDemand> = {}) =>
    wireTable(demand(over), catalog.wires)?.map((row) => row.wireId) ?? null;

  test('a wire is sized by the maker’s figures where they are recorded', () => {
    expect(wireRow(wire('pair18'))).toEqual({
      awg: 18,
      ohmsPerMeter: copperOhmsPerMeter(18),
      amps: 10,
      wireId: 'pair18',
    });
    // maker's resistance, and the lower of the maker's rating and the plan's own
    expect(wireRow(wire('pair16')).ohmsPerMeter).toBeCloseTo(0.0135, 6);
    expect(wireRow(wire('pair16')).amps).toBe(10);
    // copper-clad aluminum can't borrow the copper rating
    expect(wireRated(wire('cca14'))).toBe(false);
    expect(wireRated(wire('pair14'))).toBe(true);
  });

  test('buying it: whole spools, twice the length for single wire', () => {
    expect(wirePurchase(wire('pair16'), 20)).toMatchObject({ meters: 20, spools: 1 });
    expect(wirePurchase(wire('pair16'), 31).spools).toBe(2);
    const single = wirePurchase(wire('single16'), 20);
    expect(single.meters).toBe(40);
    expect(single.spools).toBe(2);
    expect(single.cost?.totalUSD).toBe(30);
    const unpriced = wirePurchase(wire('unpriced10'), 20);
    expect(unpriced.spools).toBeNull();
    expect(unpriced.cost).toBeNull();
  });

  test('a wire with no spool length is listed by the meter', () => {
    const list = analyze('p=rgb5&x=1&n=100&c=&wr=unpriced10');
    const bought = line(list, 'wire:unpriced10');
    expect(bought.unit).toBe('m');
    expect(bought.qty).toBe(Math.ceil(list.powerParts.wires[0].purchase.meters));
    expect(bought.qty).toBeGreaterThan(1);
  });

  test('one wire per gauge, and no gauge that a heavier one undercuts', () => {
    // 20 m of feeds: 14 AWG ($60) costs more than 12 AWG ($55), and the 20 AWG
    // reel ($200) more than everything heavier. A pair beats single wire at 16.
    expect(tableIds()).toEqual(['pair18', 'pair16', 'pair12', 'unpriced10']);
    // 200 m: the reel is now the cheapest way to buy the thinnest wire
    expect(tableIds({ feeds: 100 })).toEqual([
      'reel20',
      'pair18',
      'pair16',
      'pair12',
      'unpriced10',
    ]);
  });

  test('outdoors only wire rated for it, when there is any', () => {
    expect(tableIds({ outdoor: true })).toEqual(['marine14']);
    const indoorOnly = catalog.wires.filter((w) => w.outdoor !== true);
    expect(wireTable(demand({ outdoor: true }), indoorOnly)?.length).toBeGreaterThan(1);
  });

  test('no usable wire in the database means no table', () => {
    expect(wireTable(demand(), [])).toBeNull();
    expect(wireTable(demand(), [wire('cca14')])).toBeNull();
  });

  test('the picker ranks every wire as the one wire for all feeds', () => {
    const feeds = [{ voltage: 5, amps: 4, fuseAmps: 5, count: 10 }];
    const rows = wireRows(demand(), feeds, catalog.wires);
    expect(rows.map((r) => r.wire.id)).toEqual([
      // carry every feed within 5%: pairs by price, then single wire
      'pair16',
      'pair12',
      'pair14',
      'marine14',
      'unpriced10',
      'single16',
      // lose too much over 2 m
      'pair18',
      'reel20',
      // not copper
      'cca14',
    ]);
    const thin = rows.find((r) => r.wire.id === 'pair18')!;
    expect(thin.fits).toBe(0);
    expect(thin.overRated).toBe(false);
    expect(thin.dropFraction).toBeGreaterThan(0.05);
    // a 15 A fuse is more than 20 AWG is good for
    const hot = wireRows(
      demand(),
      [{ voltage: 12, amps: 10, fuseAmps: 15, count: 1 }],
      [wire('reel20')]
    )[0];
    expect(hot.overRated).toBe(true);
  });
});

describe('a design with the database’s power parts', () => {
  // 8 × 500 RGB5: 1200 W at 5 V, 72 feeds of 3.75 A or less
  const a = analyze('p=rgb5&x=8&n=500&c=big16');
  const parts = a.powerParts;

  test('every part is the designer’s choice', () => {
    expect(parts.supplies).toHaveLength(1);
    expect(parts.supplies[0]).toMatchObject({ voltage: 5, chosen: false, count: 5 });
    expect(parts.supplies[0].supply?.id).toBe('box5-300');
    expect(parts.fuse?.id).toBe('ato-cheap');
    expect(parts.fuseChosen).toBe(false);
    expect(parts.fuseUse).toEqual([{ rating: 5, qty: 72 }]);
    expect(parts.holder?.id).toBe('block12');
    expect(parts.holderUnits).toBe(6);
    expect(parts.wireChosen).toBeNull();
    // 18 AWG would lose 6% over 2 m; the 16 AWG pair is the thinnest that doesn't
    expect(parts.wires.map((w) => [w.wire.id, w.feeds, w.purchase.spools])).toEqual([
      ['pair16', 72, 5],
    ]);
    expect(parts.bareWire).toEqual([]);
    expect(a.groups[0].power?.longest.wire).toMatchObject({ awg: 16, wireId: 'pair16', ok: true });
    expect(a.missing).toEqual([]);
  });

  test('they are priced lines of the parts list', () => {
    expect(line(a, 'supply:box5-300')).toMatchObject({ section: 'parts', qty: 5, totalUSD: 200 });
    const fuse = line(a, 'fuse:ato-cheap:5');
    expect(fuse.qty).toBe(72);
    expect(fuse.name).toBe('ato-cheap, 5 A');
    expect(fuse.totalUSD).toBeCloseTo(14.4, 6);
    expect(fuse.priceNote).toBe('Shop price for one rating of the series at 100+');
    expect(line(a, 'holder:block12')).toMatchObject({
      category: 'Fuse block',
      qty: 6,
      totalUSD: 144,
    });
    const wire = line(a, 'wire:pair16');
    expect(wire).toMatchObject({ qty: 5, unit: 'spools', totalUSD: 200 });
    expect(wire.detail).toBe('2 m per feed, 72 feeds: 144 m, sold by the 30 m spool');
    expect(a.bom.lines.some((l) => l.section === 'extras')).toBe(false);
  });

  test('a rail split across supplies says so on that rail', () => {
    const split = issue(a, 'supply-split');
    expect(split.slot).toBe('supply');
    expect(split.rail).toBe(5);
    expect(split.message).toBe('The 5 V rail needs 5 × BOX5-300 (300 W each).');
  });

  test('the advice for a split rail depends on whether whole strings fit the supplies', () => {
    // 150 W strings: one to a 300 W supply, so five supplies can't take eight of them whole
    const cut = issue(a, 'supply-split').fix ?? '';
    expect(cut).toContain('Either use 8, so that each string stays on one supply');
    expect(cut).toContain('cut its positive (+) line between the last feed from one supply');
    expect(cut).toContain('Never connect the positive (+) outputs');
    // 60 W strings: four to a supply
    const whole = issue(analyze('p=rgb5&x=8&n=200&c='), 'supply-split').fix ?? '';
    expect(whole).toStartWith('Give each supply its own strings.');
    // One string that no single supply can run
    const one = issue(analyze('p=rgb5&x=1&n=1500&c='), 'supply-split').fix ?? '';
    expect(one).toStartWith('A string here needs more than one supply.');
    expect(one).toContain('cut its positive (+) line between the last feed from one supply');
  });

  test('outdoors the sealed parts are chosen', () => {
    const out = analyze('p=rgb5&x=8&n=500&c=big16&o=1').powerParts;
    expect(out.supplies[0].supply?.id).toBe('sealed5-300');
    expect(out.holder?.id).toBe('inline20');
    expect(out.holderUnits).toBe(72);
    expect(out.wires.map((w) => w.wire.id)).toEqual(['marine14']);
  });

  test('without power parts in the database the plan names ratings instead', () => {
    const bare = analyzeDesign(
      parseDesign(new URLSearchParams('p=rgb5&x=8&n=500&c=big16')),
      fixtureIndex()
    );
    expect(bare.powerParts.supplies[0].supply).toBeNull();
    expect(bare.powerParts.fuse).toBeNull();
    expect(bare.powerParts.wires).toEqual([]);
    expect(bare.powerParts.bareWire).toEqual([{ awg: 16, feeds: 72 }]);
    expect(bare.issues.some((i) => /-none$/.test(i.code))).toBe(false);
    const split = bare.issues.find((i) => i.code === 'supply-split');
    expect(split?.message).toBe('The 5 V rail is split across 5 supplies of 300 W.');
  });
});

describe('parts the builder chose', () => {
  test('the link’s supply, fuse, holder and wire replace the designer’s', () => {
    const a = analyze('p=rgb5&x=8&n=500&c=big16&s=box5-500&fu=mini&fh=mini-inline&wr=pair14');
    const parts = a.powerParts;
    expect(parts.supplies[0]).toMatchObject({ chosen: true, count: 3 });
    expect(parts.supplies[0].supply?.id).toBe('box5-500');
    expect(parts.fuse?.id).toBe('mini');
    expect(parts.fuseChosen).toBe(true);
    expect(parts.holder?.id).toBe('mini-inline');
    expect(parts.holderChosen).toBe(true);
    expect(parts.holderUnits).toBe(72);
    expect(parts.wireChosen?.id).toBe('pair14');
    expect(parts.wires.map((w) => w.wire.id)).toEqual(['pair14']);
    expect(line(a, 'supply:box5-500').qty).toBe(3);
    expect(line(a, 'fuse:mini:5').qty).toBe(72);
    expect(line(a, 'holder:mini-inline').category).toBe('Fuse holder');
    expect(line(a, 'wire:pair14').qty).toBe(5);
  });

  test('a supply over 60 A is flagged', () => {
    const a = analyze('p=rgb5&x=8&n=500&c=big16&s=box5-500');
    expect(issue(a, 'supply-current')).toMatchObject({ severity: 'warning', rail: 5 });
  });

  test('a supply for one kind of mains says so', () => {
    const base = index.supplies;
    const supplies = new Map(base).set('low5', {
      ...must(base, 'box5-300'),
      id: 'low5',
      name: 'LOW5',
      mainsOnly: 120,
    });
    const design = parseDesign(new URLSearchParams('p=rgb5&x=1&n=100&c=&s=low5'));
    expect(issue(analyzeDesign(design, { ...index, supplies }), 'supply-mains')).toMatchObject({
      severity: 'warning',
      rail: 5,
      message: 'LOW5 takes 120 V AC input only.',
      fix: 'Do not use it on 220–240 V outlets: choose another supply there.',
    });
    expect(codes(analyze('p=rgb5&x=1&n=100&c=&s=box5-300'))).not.toContain('supply-mains');
  });

  test('a supply that gives less on 120 V mains says which rating counts', () => {
    const base = index.supplies;
    const supplies = new Map(base).set('low5', {
      ...must(base, 'box5-300'),
      id: 'low5',
      name: 'LOW5',
      watts230: 430,
    });
    const design = parseDesign(new URLSearchParams('p=rgb5&x=1&n=100&c=&s=low5'));
    expect(issue(analyzeDesign(design, { ...index, supplies }), 'supply-mains')).toMatchObject({
      severity: 'info',
      rail: 5,
      message:
        'LOW5 outputs 300 W on 120 V AC and 430 W on 230 V AC. The designer uses the 300 W rating.',
    });
  });

  test('a supply for a voltage the design doesn’t use is reported, not dropped', () => {
    const a = analyze('p=rgb5&x=1&n=100&c=&s=box12-150');
    expect(a.powerParts.supplies[0].chosen).toBe(false);
    expect(a.powerParts.unusedSupplies.map((s) => s.id)).toEqual(['box12-150']);
    expect(issue(a, 'supply-unused').message).toBe(
      'BOX12-150 is a 12 V supply, and nothing in this design runs at 12 V.'
    );
    // two chosen for one rail: the first is used
    const two = analyze('p=rgb5&x=1&n=100&c=&s=box5-300&s=box5-50');
    expect(two.powerParts.supplies[0].supply?.id).toBe('box5-300');
    expect(issue(two, 'supply-unused').message).toContain('already has a chosen supply');
  });

  test('each rail takes the chosen supply of its own voltage', () => {
    const a = analyze('p=rgb5&x=1&n=100&c=&p=ic-ic12&x=1&n=100&c=&s=box12-150&s=box5-50');
    expect(a.powerParts.supplies.map((s) => [s.voltage, s.supply?.id, s.chosen])).toEqual([
      [5, 'box5-50', true],
      [12, 'box12-150', true],
    ]);
    expect(a.powerParts.unusedSupplies).toEqual([]);
  });

  test('a holder for another fuse size is an error', () => {
    const a = analyze('p=rgb5&x=1&n=100&c=&fu=mini&fh=inline20');
    expect(issue(a, 'holder-type')).toMatchObject({ severity: 'error', slot: 'holder' });
    expect(issue(a, 'holder-type').message).toBe('Inline 20 takes ATO fuses; mini is Mini.');
  });

  test('a holder too light for the fuses is a warning', () => {
    // 20 A feeds take 25 A fuses; the in-line holder is good for 20 A
    const a = analyze('p=rgb5&x=1&n=1000&c=&a=20&fh=inline20');
    expect(a.powerParts.fuseUse).toEqual([{ rating: 25, qty: 4 }]);
    expect(issue(a, 'holder-current').severity).toBe('warning');
  });

  test('a wire below its fuse, and one that loses too much, are both said', () => {
    const light = analyze('p=rgb5&x=1&n=1000&c=&a=10&wr=reel20');
    expect(issue(light, 'wire-ampacity').message).toBe(
      'reel20 is limited to 5 A here, below the 15 A it must be able to carry.'
    );
    const long = analyze('p=rgb5&x=1&n=60&c=&wr=pair18&w=5');
    const run = issue(long, 'wire-run');
    expect(run.message).toContain('Over 5 m, 18 AWG loses');
    expect(run.fix).toContain('Choose a heavier wire');
    expect(codes(long)).not.toContain('wire-ampacity');
  });

  test('wire that isn’t copper, or isn’t rated, is flagged', () => {
    const a = analyze('p=rgb5&x=1&n=60&c=&wr=cca14');
    expect(issue(a, 'wire-material').severity).toBe('warning');
    expect(issue(a, 'wire-unrated').severity).toBe('info');
    expect(issue(analyze('p=rgb5&x=1&n=60&c=&wr=pair14&o=1'), 'wire-outdoor').slot).toBe('wire');
  });

  test('a fuse series too small for a feed says what the feed needs', () => {
    // 30 A feeds need 37.5 A; the Mini series stops at 30 A
    const a = analyze('p=rgb5&x=1&n=1000&c=&a=30&fu=mini');
    expect(a.groups[0].power?.longest.fuseAmps).toBeNull();
    expect(issue(a, 'fuse-range').message).toBe(
      'mini goes up to 30 A; a 30 A feed needs a 37.5 A fuse or larger.'
    );
  });

  test('a rail above the fuse’s or holder’s voltage rating is an error', () => {
    const a = analyze('p=rgb5&x=1&n=100&c=');
    const parts = a.powerParts;
    const issues = powerPartIssues(
      {
        ...parts,
        demand: { ...parts.demand, maxVoltage: 48 },
        holderNeed: { ...parts.holderNeed, maxVoltage: 48 },
      },
      a.power.rails,
      feedNeeds(a.groups.map((g) => g.power)),
      catalog
    );
    expect(issues.find((i) => i.code === 'fuse-voltage')).toMatchObject({
      severity: 'error',
      message: 'ato-cheap is rated 32 V DC, below the 48 V rail.',
    });
    expect(issues.find((i) => i.code === 'holder-voltage')?.severity).toBe('error');
  });

  test('a part that has left the database is a missing part', () => {
    const a = analyze('p=rgb5&x=1&n=100&c=&s=gone&fu=gone-fuse&fh=gone-holder&wr=gone-wire');
    expect(a.missing.map((m) => [m.slot, m.id])).toEqual([
      ['fuse', 'gone-fuse'],
      ['wire', 'gone-wire'],
      ['supply', 'gone'],
      ['holder', 'gone-holder'],
    ]);
    // …and the designer chooses in its place
    expect(a.powerParts.supplies[0].supply).not.toBeNull();
    expect(a.powerParts.fuse?.id).toBe('ato-cheap');
  });

  test('a fuse entry is not a holder, and the other way round', () => {
    expect(ids(catalog.fuses)).toEqual(['ato-cheap', 'ato-dear', 'lp58', 'mini']);
    expect(ids(catalog.holders).sort()).toEqual(['block12', 'inline20', 'inline30', 'mini-inline']);
  });
});

describe('a rail the database can’t supply or fuse', () => {
  const a = analyze('p=rgb5&x=1&n=100&c=');

  test('nothing to plan means nothing to say', () => {
    const empty = analyze('');
    expect(empty.powerParts.supplies).toEqual([]);
    expect(empty.powerParts.fuse).toBeNull();
    expect(empty.issues).toEqual([]);
    expect(empty.bom.lines).toEqual([]);
  });

  test('a supply-less rail gets a rating line and a note', () => {
    const noSupplies = analyzeDesign(a.design, {
      ...index,
      supplies: new Map([['box12-150', must(index.supplies, 'box12-150')]]),
    });
    expect(noSupplies.powerParts.supplies[0].supply).toBeNull();
    expect(noSupplies.issues.find((i) => i.code === 'supply-none')?.rail).toBe(5);
    expect(line(noSupplies, 'supply:5').section).toBe('extras');
  });

  test('fuses with no holder in the database get a holder line by type', () => {
    // Only a Mini holder: the designer would turn to Mini fuses, so the builder insists on ATO
    const design = parseDesign(new URLSearchParams('p=rgb5&x=1&n=100&c=&fu=ato-cheap'));
    const miniOnly = new Map([['mini-inline', must(index.holders, 'mini-inline')]]);
    const noHolders = analyzeDesign(design, { ...index, holders: miniOnly });
    expect(noHolders.powerParts.holder).toBeNull();
    expect(noHolders.issues.find((i) => i.code === 'holder-none')?.slot).toBe('holder');
    const holder = line(noHolders, 'holder:ATO');
    expect(holder.section).toBe('extras');
    expect(holder.name).toMatch(
      /^Holder or fuse block for ATO fuses, rated for at least 5 V DC and [\d.]+ A per circuit$/
    );
    // left to itself, the designer takes the series it can hold
    const auto = analyzeDesign(a.design, { ...index, holders: miniOnly });
    expect(auto.powerParts.fuse?.id).toBe('mini');
    // an empty category is nothing to remark on
    const empty = analyzeDesign(a.design, { ...index, holders: new Map() });
    expect(empty.powerParts.fuse?.id).toBe('ato-cheap');
    expect(empty.issues.some((i) => i.code === 'holder-none')).toBe(false);
    expect(line(empty, 'holder:ATO').section).toBe('extras');
  });
});
