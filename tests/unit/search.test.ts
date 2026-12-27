import { describe, expect, test } from 'bun:test';
import {
  entryAtAddress,
  listFilter,
  prepareIndex,
  queryFromPath,
  searchIndex,
  shorterQueries,
  type SearchDoc,
} from '../../app/lib/search';
import { highlightParts, queryTerms, squash } from '../../app/lib/search-text';
import { buildSearchText, matchesSearch } from '../../app/lib/table-model';

// Synthetic index: real entries change under other workstreams' feet.
const docs: SearchDoc[] = [
  { c: 'pixels', i: 'ws2812', n: 'WS2812', b: 'WorldSemi', a: ['WS2812B', 'NeoPixel'] },
  { c: 'pixels', i: 'ws2815', n: 'WS2815', b: 'WorldSemi' },
  { c: 'pixels', i: 'sk6812-rgbw', n: 'SK6812 RGBW', b: 'Opsco' },
  { c: 'pixel-ics', i: 'ws2811', n: 'WS2811', b: 'WorldSemi', t: 'SOP8 12V strips' },
  {
    c: 'controllers',
    i: 'falcon-f16v4',
    n: 'Falcon F16V4',
    b: 'PixelController, LLC',
    k: '16 outputs',
    t: 'Art-Net sACN DDP Ethernet',
  },
  { c: 'controllers', i: 'falcon-f48', n: 'Falcon F48', b: 'PixelController, LLC' },
  {
    c: 'controllers',
    i: 'old-box',
    n: 'Old Box',
    b: 'Acme',
    s: 'discontinued',
    t: 'Art-Net bridge',
  },
  { c: 'controllers', i: 'new-box', n: 'New Box', b: 'Acme', t: 'Art-Net bridge' },
  { c: 'drive-libraries', i: 'fastled', n: 'FastLED', b: 'Daniel Garcia', t: 'WS2812 APA102' },
  { c: 'pattern-drivers', i: 'wled', n: 'WLED', b: 'Aircoookie' },
];
const index = prepareIndex(docs);
const ids = (query: string) => searchIndex(index, query).map((hit) => hit.doc.i);
const expectAll = (found: string[], wanted: string[]) => {
  for (const id of wanted) expect(found).toContain(id);
};

describe('matching', () => {
  test('part numbers match in any case, spacing or punctuation', () => {
    expect(ids('ws2812')[0]).toBe('ws2812');
    expect(ids('WS 2812')[0]).toBe('ws2812');
    expect(ids('ws-2812')[0]).toBe('ws2812');
    expect(ids('f16 v4')).toEqual(['falcon-f16v4']);
    expect(squash('WS2812-B')).toBe(squash('ws 2812 b'));
  });

  test('a partial number finds the family', () => {
    expectAll(ids('281'), ['ws2812', 'ws2815', 'ws2811']);
    expect(ids('281')).not.toContain('sk6812-rgbw');
  });

  test('other names for the same part find it', () => {
    expect(ids('neopixel')[0]).toBe('ws2812');
    expect(ids('ws2812b')[0]).toBe('ws2812');
  });

  test('every word must match somewhere', () => {
    expect(ids('falcon f48')).toEqual(['falcon-f48']);
    expect(ids('falcon ethernet')).toEqual(['falcon-f16v4']);
    expect(ids('falcon zigbee')).toEqual([]);
  });

  test('a query without results has shorter ones that work', () => {
    expect(shorterQueries(index, 'falcon zigbee')).toEqual(['falcon']);
    expect(shorterQueries(index, 'falcon f48 zigbee')).toEqual(['falcon f48']);
    // Leaving one word out isn't enough: each that finds something, once
    expect(shorterQueries(index, 'falcon zigbee matter acme')).toEqual(['falcon', 'acme']);
    expect(shorterQueries(index, 'zigbee')).toEqual([]);
    expect(shorterQueries(index, 'zigbee matter')).toEqual([]);
  });

  test('one-letter slips still find the name', () => {
    expectAll(ids('falcn'), ['falcon-f16v4', 'falcon-f48']);
    expect(ids('fastld')).toEqual(['fastled']);
  });

  test('nothing matches an empty query or nonsense', () => {
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
    expect(ids('qqqqqqq')).toEqual([]);
  });
});

describe('spelling variants', () => {
  const spelled = prepareIndex([
    { c: 'x', i: 'artnet', n: 'Node A', t: 'Art-Net | Ethernet' },
    { c: 'x', i: 'artnet-2', n: 'ArtNet Receive' },
    { c: 'x', i: 'art', n: 'Network of art', t: 'net art' },
    { c: 'x', i: 'sacn', n: 'Node B', t: 'sACN' },
    { c: 'x', i: 'e131', n: 'Node C', t: 'E1.31 (multicast)' },
    { c: 'x', i: 'wifi', n: 'Node D', t: 'Wi-Fi' },
    { c: 'x', i: '12v', n: 'Strip A', t: 'Runs at 12 V, draws 1.5 A' },
    { c: 'x', i: '12-24v', n: 'Strip B', t: '12V–24V input' },
    { c: 'x', i: '15a', n: 'Fuse', t: 'Rated 15A at 512V, 12 circuits, video' },
    { c: 'x', i: 'pi5', n: 'Raspberry Pi 5' },
    { c: 'x', i: 'hat', n: 'RPi HAT' },
    { c: 'x', i: 'pillow', n: 'Pillow', t: 'raspberry red' },
    { c: 'x', i: 'chip', n: 'Reader', t: 'Decodes WS2812 and APA-102' },
  ]);
  const found = (query: string) =>
    searchIndex(spelled, query)
      .map((hit) => hit.doc.i)
      .sort();

  const SPELLINGS: [string[], string[]][] = [
    [
      ['artnet', 'art-net', 'Art Net', 'ArtNet'],
      ['artnet', 'artnet-2'],
    ],
    [
      ['sacn', 'sACN', 'e131', 'E1.31', 'e 1.31'],
      ['e131', 'sacn'],
    ],
    [['wifi', 'wi-fi', 'Wi Fi', 'wi‑fi'], ['wifi']],
    [
      ['12v', '12 V', '12-volt', '12 volts'],
      ['12-24v', '12v'],
    ],
    [['24v', '24 v'], ['12-24v']],
    [['1.5a', '1.5 A', '1.5 amps'], ['12v']],
    [['15a', '15 A'], ['15a']],
    [
      ['rpi', 'raspi', 'raspberry pi', 'raspberry-pi', 'raspberrypi'],
      ['hat', 'pi5'],
    ],
    [['rpi5', 'rpi 5', 'raspberry pi 5'], ['pi5']],
    [['ws2812', 'ws-2812', 'ws 2812'], ['chip']],
    [['apa102', 'apa-102', 'APA 102'], ['chip']],
  ];
  for (const [spellings, expected] of SPELLINGS) {
    test(`${spellings.join(', ')}: the same entries, and only those`, () => {
      for (const query of spellings) expect([query, found(query)]).toEqual([query, expected]);
    });
  }

  test('the spelling that was typed ranks first, and an exact name above all', () => {
    expect(searchIndex(spelled, 'rpi')[0].doc.i).toBe('hat');
    expect(searchIndex(spelled, 'raspberry pi')[0].doc.i).toBe('pi5');
    expect(searchIndex(spelled, 'artnet receive')[0].doc.i).toBe('artnet-2');
    expect(ids('ws-2812')[0]).toBe('ws2812');
  });

  test('a half-typed word keeps matching on the way', () => {
    for (const query of ['art', 'art-', 'art-n', 'artn']) expect(found(query)).toContain('artnet');
    for (const query of ['e1', 'e1.', 'e1.3']) expect(found(query)).toContain('e131');
  });

  test('the category tables read text the same way', () => {
    const text = buildSearchText({
      id: 'node',
      name: 'Node',
      inputs: { protocols: ['Art-Net', 'E1.31'] },
      notes: 'Runs at 12 V from a Raspberry Pi',
    } as never);
    const matches = (query: string) => matchesSearch(text, queryTerms(query));
    const hits = ['artnet', 'art net', 'sacn', '12v', '12 volt', 'rpi', 'node 12v'];
    expect(hits.filter((query) => !matches(query))).toEqual([]);
    expect(['2v', 'wifi', 'node 24v'].filter(matches)).toEqual([]);
  });
});

describe('filtering a list', () => {
  const parts = [
    { name: 'WS2811' },
    { name: 'WS2812', aliases: ['WS2812B', 'NeoPixel'] },
    { name: 'SK6812', aliases: ['SK6812MINI-E'] },
  ];
  const filter = listFilter(parts, (part) => ({ n: part.name, a: part.aliases }));
  const names = (query: string) => [...filter(query)].map((part) => part.name);

  test('other names count, and nothing typed keeps everything', () => {
    expect(names('')).toEqual(['WS2811', 'WS2812', 'SK6812']);
    expect(names('ws2812b')).toEqual(['WS2812']);
    expect(names('neopixel')).toEqual(['WS2812']);
    expect(names('sk6812 mini')).toEqual(['SK6812']);
  });

  test('near misses show up only when nothing matches outright', () => {
    expect(names('ws2812')).toEqual(['WS2812']);
    expect(names('ws2813')).toEqual(['WS2811', 'WS2812']);
    expect(names('zzzz')).toEqual([]);
  });
});

describe('ranking', () => {
  test('a name match outranks a mention in other fields', () => {
    const result = ids('ws2812');
    expect(result[0]).toBe('ws2812');
    // FastLED only mentions WS2812 in its text
    expect(result.indexOf('fastled')).toBeGreaterThan(result.indexOf('ws2812'));
  });

  test('an exact name beats a longer name that starts with it', () => {
    expect(ids('wled')[0]).toBe('wled');
  });

  test('maker matches rank below name matches but are found', () => {
    expectAll(ids('worldsemi'), ['ws2812', 'ws2815', 'ws2811']);
    expectAll(ids('pixelcontroller'), ['falcon-f16v4', 'falcon-f48']);
  });

  test('current products come before discontinued ones among equals', () => {
    const result = ids('art-net bridge');
    expect(result.indexOf('new-box')).toBeLessThan(result.indexOf('old-box'));
  });

  test('the limit is honored', () => {
    expect(searchIndex(index, 'w', 2).length).toBe(2);
  });
});

describe('highlighting', () => {
  test('marks literal occurrences of each term', () => {
    expect(highlightParts('Falcon F16V4', 'falc 16')).toEqual([
      { text: 'Falc', match: true },
      { text: 'on F', match: false },
      { text: '16', match: true },
      { text: 'V4', match: false },
    ]);
  });

  const marked = (text: string, query: string) => {
    const parts = highlightParts(text, query);
    expect(parts.map((part) => part.text).join('')).toBe(text);
    return parts.filter((part) => part.match).map((part) => part.text);
  };

  test('another spelling of the query is marked where it stands in the text', () => {
    expect(marked('Artnet to WS2812', 'art-net')).toEqual(['Artnet']);
    expect(marked('Feather M0 Wi-Fi', 'wifi')).toEqual(['Wi-Fi']);
    expect(marked('Raspberry Pi 5', 'rpi')).toEqual(['Raspberry Pi']);
    expect(marked('The RPi HAT', 'raspberry pi')).toEqual(['RPi']);
    expect(marked('Raspberry Pi 4 Model B', 'rpi4')).toEqual(['Raspberry Pi', '4']);
    expect(marked('sACN bridge', 'e1.31')).toEqual(['sACN']);
    expect(marked('LED strip, 12 V, 5 m', '12v')).toEqual(['12 V']);
    expect(marked('WS2812', 'ws-2812')).toEqual(['WS2812']);
    expect(marked('SK6812-RGBW', 'sk6812rgbw')).toEqual(['SK6812-RGBW']);
  });

  test('accents before the match do not shift it', () => {
    expect(marked('Café Wi-Fi', 'wifi')).toEqual(['Wi-Fi']);
    expect(marked('Café Pixel', 'pixel')).toEqual(['Pixel']);
    expect(marked('Žárovka', 'zar')).toEqual(['Žár']);
  });

  test('no query, no marks', () => {
    expect(highlightParts('Falcon', '')).toEqual([{ text: 'Falcon', match: false }]);
  });
});

describe('missing-page suggestions', () => {
  test('the last path segment becomes the query', () => {
    expect(queryFromPath('/pixels/ws2812b')).toBe('ws2812b');
    expect(queryFromPath('/controllers/falcon-f16-v4/')).toBe('falcon f16 v4');
    expect(queryFromPath('/old/page.html')).toBe('page');
    expect(queryFromPath('/')).toBe('');
    expect(queryFromPath('/a/%E0%A4%A')).toBe('%E0%A4%A');
  });

  test('an address that names one entry in another way finds it', () => {
    const found = (path: string) => entryAtAddress(prepareIndex(docs), path)?.i;
    expect(found('/pixels/ws2812b')).toBe('ws2812');
    expect(found('/Pixels/WS-2812')).toBe('ws2812');
    expect(found('/neopixel')).toBe('ws2812');
    expect(found('/pixels/ws2811')).toBeUndefined(); // that one is an IC
    expect(found('/pixels/ws28')).toBeUndefined();
    expect(found('/')).toBeUndefined();
  });

  test('a name two entries share is nobody’s address', () => {
    const twice = prepareIndex([
      { c: 'pixels', i: 'a', n: 'A', a: ['Same'] },
      { c: 'pixels', i: 'b', n: 'B', a: ['Same'] },
    ]);
    expect(entryAtAddress(twice, '/pixels/same')).toBeNull();
  });
});
