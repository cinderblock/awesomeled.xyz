import { describe, expect, test } from 'bun:test';
import {
  addGroup,
  DEFAULTS,
  describeLayout,
  designQuery,
  duplicateGroup,
  emptyDesign,
  isEmptyDesign,
  layoutTotal,
  LIMITS,
  parseDesign,
  parseLayout,
  removeGroup,
  serializeDesign,
  setController,
  setHost,
  setSupply,
  stringLengths,
  updateGroup,
  type Design,
} from '../../app/lib/designer';

const parse = (query: string) => parseDesign(new URLSearchParams(query));

describe('links from the first version of the designer', () => {
  test('a single group', () => {
    const design = parse('p=ws2812&x=8&n=500&c=falcon-f16v5&g=xlights');
    expect(design.groups).toHaveLength(1);
    expect(design.groups[0]).toMatchObject({
      pixel: 'ws2812',
      controller: 'falcon-f16v5',
      layout: { strings: 8, perString: 500 },
      shifter: '',
      connector: '',
      voltage: null,
      name: '',
    });
    expect(design.source).toBe('xlights');
    expect(design.brightness).toBe(100);
    expect(design.targetFps).toBe(30);
  });

  test('several groups, aligned by position', () => {
    const design = parse('p=ws2812&x=2&n=100&c=a&p=apa102&x=1&n=60&c=&g=standalone');
    expect(design.groups.map((g) => g.pixel)).toEqual(['ws2812', 'apa102']);
    expect(design.groups.map((g) => g.controller)).toEqual(['a', '']);
    expect(design.groups[1].layout).toEqual({ strings: 1, perString: 60 });
    expect(design.source).toBe('standalone');
  });

  test('per-string lengths are dot separated', () => {
    const design = parse('p=ws2812&x=3&n=150.200.80&c=');
    expect(design.groups[0].layout).toEqual({
      strings: 3,
      perString: 200,
      lengths: [150, 200, 80],
    });
    expect(layoutTotal(design.groups[0].layout)).toBe(430);
  });

  test('the shortest possible link still works', () => {
    const design = parse('p=ws2812&n=500');
    expect(design.groups[0].layout).toEqual({ strings: 1, perString: 500 });
  });

  test('a dev board keeps its prefix', () => {
    expect(parse('p=ws2812&c=mb-esp-32s').groups[0].controller).toBe('mb-esp-32s');
  });
});

describe('parsing', () => {
  test('no parameters is the empty design', () => {
    expect(parse('')).toEqual(emptyDesign());
    expect(isEmptyDesign(parse(''))).toBe(true);
  });

  test('a controller-only link makes a group', () => {
    const design = parse('c=falcon-f16v5');
    expect(design.groups).toHaveLength(1);
    expect(design.groups[0].pixel).toBe('');
    expect(design.groups[0].controller).toBe('falcon-f16v5');
  });

  test('new per-group keys', () => {
    const design = parse('p=ic-ws2811&x=4&n=100&c=x&v=12&l=quad&k=pigtail&gn=Roof+line');
    expect(design.groups[0]).toMatchObject({
      pixel: 'ic-ws2811',
      voltage: 12,
      shifter: 'quad',
      connector: 'pigtail',
      name: 'Roof line',
    });
  });

  test('pixels per meter of a strip', () => {
    const design = parse('p=a&x=1&n=300&c=&m=60&p=b&x=1&n=50&c=&m=');
    expect(design.groups.map((g) => g.perMeter)).toEqual([60, null]);
    expect(parse('p=a&m=12.5').groups[0].perMeter).toBe(12.5);
    expect(parse('p=a&m=nope').groups[0].perMeter).toBeNull();
    expect(parse('p=a&m=0').groups[0].perMeter).toBeNull();
    expect(parse('p=a&m=99999').groups[0].perMeter).toBe(LIMITS.perMeter[1]);
    // Written for every group or for none, like the other optional keys
    const query = 'p=a&x=1&n=300&c=&m=60&p=b&x=1&n=50&c=&m=';
    expect(designQuery(parse(query))).toBe(query);
    expect(designQuery(parse('p=a&x=1&n=300&c='))).toBe('p=a&x=1&n=300&c=');
    expect(isEmptyDesign(parse('m=60'))).toBe(false);
  });

  test('system keys', () => {
    const design = parse('p=a&b=30&f=60&a=5&w=7.5&o=1&t=My+show');
    expect(design).toMatchObject({
      brightness: 30,
      targetFps: 60,
      feedAmps: 5,
      wireMeters: 7.5,
      outdoor: true,
      title: 'My show',
    });
  });

  test('nonsense falls back to defaults and limits', () => {
    const design = parse('p=a&x=abc&n=-5&b=900&f=0&a=-1&w=nope&v=zero');
    expect(design.groups[0].layout).toEqual({ strings: 1, perString: DEFAULTS.perString });
    expect(design.groups[0].voltage).toBeNull();
    expect(design.brightness).toBe(100);
    expect(design.targetFps).toBe(DEFAULTS.targetFps);
    expect(design.feedAmps).toBe(DEFAULTS.feedAmps);
    expect(design.wireMeters).toBe(DEFAULTS.wireMeters);

    expect(parse('p=a&x=99999&n=99999999').groups[0].layout).toEqual({
      strings: LIMITS.strings,
      perString: LIMITS.perString,
    });
    expect(parse('p=a&b=0.2').brightness).toBe(1);
  });

  test('group count is capped', () => {
    const query = Array.from({ length: 40 }, () => 'p=a&x=1&n=10&c=').join('&');
    expect(parse(query).groups).toHaveLength(LIMITS.groups);
  });

  test('free text is cleaned and capped', () => {
    const design = parse(
      `t=${encodeURIComponent('  a\tb\n\u0007c  ')}&p=a&gn=${encodeURIComponent('x'.repeat(200))}`
    );
    expect(design.title).toBe('a b c');
    expect(design.groups[0].name).toHaveLength(LIMITS.groupName);
  });
});

describe('serializing', () => {
  test('the empty design has no query string', () => {
    expect(designQuery(emptyDesign())).toBe('');
  });

  test('defaults are left out', () => {
    const design = updateGroup(emptyDesign(), 0, { pixel: 'ws2812' });
    expect(designQuery(design)).toBe('p=ws2812&x=1&n=150&c=');
  });

  test('a first-generation link survives a round trip unchanged', () => {
    const query = 'p=ws2812&x=8&n=500&c=falcon-f16v5&g=xlights';
    expect(designQuery(parse(query))).toBe(query);
  });

  test('optional per-group keys are written for every group or none', () => {
    let design = parse('p=a&x=1&n=10&c=&p=b&x=2&n=20&c=');
    design = updateGroup(design, 1, { shifter: 'quad', name: 'Tree' });
    const params = serializeDesign(design);
    expect(params.getAll('l')).toEqual(['', 'quad']);
    expect(params.getAll('gn')).toEqual(['', 'Tree']);
    expect(params.has('k')).toBe(false);
    expect(params.has('v')).toBe(false);
    // and it parses back to the same thing
    expect(parseDesign(params)).toEqual(design);
  });

  test('everything round-trips', () => {
    const design: Design = {
      title: 'Yard & house, 2026',
      groups: [
        {
          pixel: 'ic-ws2811',
          voltage: 12,
          layout: { strings: 3, perString: 200, lengths: [150, 200, 80] },
          controller: 'falcon-f16v5',
          host: '',
          shifter: '',
          connector: 'pigtails',
          name: 'Roof line',
          perMeter: null,
        },
        {
          pixel: 'apa102',
          voltage: null,
          layout: { strings: 4, perString: 144 },
          controller: 'ad-pi-hat',
          host: 'mb-raspberry-pi-4',
          shifter: 'sn74ahct125n',
          connector: '',
          name: '',
          perMeter: 144,
        },
      ],
      source: 'xlights',
      supplies: ['lrs-350-5', 'lrs-150-12'],
      fuse: 'littelfuse-atof',
      holder: 'blue-sea-5026',
      wire: 'ancor-duplex-16-2',
      brightness: 30,
      targetFps: 40,
      feedAmps: 3.5,
      wireMeters: 4.25,
      outdoor: true,
    };
    const query = designQuery(design);
    expect(parse(query)).toEqual(design);
    // and the canonical form is stable
    expect(designQuery(parse(query))).toBe(query);
  });
});

describe('host boards (link key h)', () => {
  test('a link without the key leaves the host to the designer', () => {
    const design = parse('p=ws2812&x=1&n=100&c=ad-pi-hat');
    expect(design.groups[0].host).toBe('');
    expect(designQuery(design)).toBe('p=ws2812&x=1&n=100&c=ad-pi-hat');
  });

  test('a chosen host is carried per group, right after its controller', () => {
    const design = parse('p=ws2812&x=1&n=100&c=ad-pi-hat&h=mb-raspberry-pi-4');
    expect(design.groups[0].host).toBe('mb-raspberry-pi-4');
    expect(designQuery(design)).toBe('p=ws2812&x=1&n=100&c=ad-pi-hat&h=mb-raspberry-pi-4');
  });

  test('the key is written for every group or none, so positions stay aligned', () => {
    const design = parse('p=a&x=1&n=10&c=big&p=b&x=1&n=10&c=ad-hat&h=&h=mb-pi');
    expect(design.groups.map((g) => g.host)).toEqual(['', 'mb-pi']);
    expect(serializeDesign(design).getAll('h')).toEqual(['', 'mb-pi']);
    expect(parseDesign(serializeDesign(design))).toEqual(design);
  });

  test('a host alone is not an empty design, and survives a round trip', () => {
    const design = parse('h=mb-pi');
    expect(isEmptyDesign(design)).toBe(false);
    expect(parse(designQuery(design))).toEqual(design);
  });

  test('choosing a host sets it for every group that shares the controller', () => {
    const design = parse('p=a&x=1&n=10&c=ad-hat&p=b&x=1&n=10&c=ad-hat&p=c&x=1&n=10&c=other');
    const chosen = setHost(design, 'ad-hat', 'mb-pi');
    expect(chosen.groups.map((g) => g.host)).toEqual(['mb-pi', 'mb-pi', '']);
    expect(setHost(chosen, 'ad-hat', '').groups.map((g) => g.host)).toEqual(['', '', '']);
    expect(setHost(design, '', 'mb-pi')).toBe(design);
  });

  test('a group joining a controller takes its host; any other change drops the old one', () => {
    const design = parse('p=a&x=1&n=10&c=ad-hat&h=mb-pi&p=b&x=1&n=10&c=&h=');
    expect(setController(design, 1, 'ad-hat').groups[1]).toMatchObject({
      controller: 'ad-hat',
      host: 'mb-pi',
    });
    expect(setController(design, 0, 'ad-other').groups[0]).toMatchObject({
      controller: 'ad-other',
      host: '',
    });
    expect(setController(design, 0, '').groups[0]).toMatchObject({ controller: '', host: '' });
  });

  test('a duplicated group keeps its controller and host', () => {
    const design = duplicateGroup(parse('p=a&x=1&n=10&c=ad-hat&h=mb-pi'), 0);
    expect(design.groups.map((g) => g.host)).toEqual(['mb-pi', 'mb-pi']);
  });
});

describe('power parts (link keys s, fu, fh, wr)', () => {
  test('a link without the keys leaves every part to the designer', () => {
    const design = parse('p=ws2812&x=8&n=300&c=falcon-f16v5');
    expect(design).toMatchObject({ supplies: [], fuse: '', holder: '', wire: '' });
    expect(designQuery(design)).toBe('p=ws2812&x=8&n=300&c=falcon-f16v5');
  });

  test('chosen parts are written once each, after the source', () => {
    const query =
      'p=ws2812&x=8&n=300&c=&g=xlights&s=lrs-350-5&fu=atof&fh=blue-sea-5026&wr=duplex-16&b=30';
    const design = parse(query);
    expect(design).toMatchObject({
      supplies: ['lrs-350-5'],
      fuse: 'atof',
      holder: 'blue-sea-5026',
      wire: 'duplex-16',
    });
    expect(designQuery(design)).toBe(query);
  });

  test('one supply per rail: the key repeats, in the order chosen', () => {
    const design = parse('p=a&x=1&n=10&c=&s=five&s=twelve');
    expect(design.supplies).toEqual(['five', 'twelve']);
    expect(serializeDesign(design).getAll('s')).toEqual(['five', 'twelve']);
  });

  test('repeats, blanks and stray spaces are cleaned, and the count is capped', () => {
    expect(parse('s=a&s=&s=%20a%20&s=b&fu=%20x%20').supplies).toEqual(['a', 'b']);
    expect(parse('fu=%20x%20&fh=%20y&wr=z%20')).toMatchObject({
      fuse: 'x',
      holder: 'y',
      wire: 'z',
    });
    const many = Array.from({ length: 20 }, (_, i) => `s=psu${i}`).join('&');
    expect(parse(many).supplies).toHaveLength(LIMITS.supplies);
  });

  test('a power part alone is not an empty design, and survives a round trip', () => {
    for (const query of ['s=psu', 'fu=fuse', 'fh=holder', 'wr=wire']) {
      const design = parse(query);
      expect(isEmptyDesign(design)).toBe(false);
      expect(designQuery(design).endsWith(`&${query}`)).toBe(true);
      expect(parse(designQuery(design))).toEqual(design);
    }
  });

  test('setSupply swaps one rail’s supply and leaves the others', () => {
    const design = parse('p=a&x=1&n=10&c=&s=five&s=twelve');
    expect(setSupply(design, 'five', 'big-five').supplies).toEqual(['twelve', 'big-five']);
    // a rail on the designer's choice has nothing to replace
    expect(setSupply(design, '', 'twenty-four').supplies).toEqual([
      'five',
      'twelve',
      'twenty-four',
    ]);
    // back to the designer's choice
    expect(setSupply(design, 'twelve', '').supplies).toEqual(['five']);
    // choosing one already in the link doesn't list it twice
    expect(setSupply(design, 'five', 'twelve').supplies).toEqual(['twelve']);
    expect(design.supplies).toEqual(['five', 'twelve']);
  });
});

describe('layouts', () => {
  test('parseLayout accepts commas, spaces and plus signs', () => {
    expect(parseLayout('', '150, 200 +80').lengths).toEqual([150, 200, 80]);
    expect(parseLayout('4', '250')).toEqual({ strings: 4, perString: 250 });
    expect(parseLayout('', '')).toEqual({ strings: 1, perString: DEFAULTS.perString });
  });

  test('a single listed length is a uniform layout', () => {
    expect(parseLayout('3', '150.')).toEqual({ strings: 3, perString: 150 });
  });

  test('helpers', () => {
    const uniform = { strings: 4, perString: 250 };
    const varied = { strings: 3, perString: 200, lengths: [150, 200, 80] };
    expect(layoutTotal(uniform)).toBe(1000);
    expect(stringLengths(uniform)).toEqual([250, 250, 250, 250]);
    expect(stringLengths(varied)).toEqual([150, 200, 80]);
    expect(describeLayout(uniform)).toBe('4 × 250');
    expect(describeLayout(varied)).toBe('3 strings (150 + 200 + 80)');
    expect(describeLayout({ strings: 2, perString: 1500 })).toBe('2 × 1,500');
  });
});

describe('edits', () => {
  const base = parse('p=a&x=1&n=10&c=x&p=b&x=2&n=20&c=y');

  test('updateGroup changes one group only', () => {
    const next = updateGroup(base, 1, { controller: 'z' });
    expect(next.groups[1].controller).toBe('z');
    expect(next.groups[0]).toEqual(base.groups[0]);
    expect(base.groups[1].controller).toBe('y'); // not mutated
  });

  test('addGroup appends, up to the limit', () => {
    expect(addGroup(base).groups).toHaveLength(3);
    let full = base;
    for (let i = 0; i < 40; i++) full = addGroup(full);
    expect(full.groups).toHaveLength(LIMITS.groups);
  });

  test('duplicateGroup copies in place without sharing the layout', () => {
    const next = duplicateGroup(base, 0);
    expect(next.groups.map((g) => g.pixel)).toEqual(['a', 'a', 'b']);
    expect(next.groups[1].layout).toEqual(base.groups[0].layout);
    expect(next.groups[1].layout).not.toBe(base.groups[0].layout);
  });

  test('removing the last group leaves an empty one', () => {
    expect(removeGroup(base, 0).groups.map((g) => g.pixel)).toEqual(['b']);
    const single = parse('p=a&x=1&n=10&c=x');
    expect(removeGroup(single, 0).groups).toEqual(emptyDesign().groups);
  });
});
