import { describe, expect, test } from 'bun:test';
import { loadCategoryData } from '../../app/lib/data';
import { factWording, spacedUnits } from '../../app/lib/fact-wording';
import { factColumns, keyFacts } from '../../app/lib/key-facts.server';
import { entrySeo } from '../../app/lib/seo.server';
import { CATEGORIES, type BaseEntry } from '../../app/lib/types';

const pixels = CATEGORIES.find((c) => c.id === 'pixels')!;

const pixel = {
  id: 'test-led',
  name: 'Test LED',
  creator: 'Acme',
  electrical: { led_voltage: '12V', supply_voltage: '5V' },
  color: { channel_bits: [8] },
} as unknown as BaseEntry;

describe('key facts', () => {
  test('say what each value is', () => {
    expect(keyFacts('pixels', pixel, factColumns('pixels'))).toEqual([
      '12 V LEDs',
      '5 V logic',
      '8-bit color',
    ]);
  });

  test('every column that can be one has its wording', () => {
    const missing = CATEGORIES.flatMap(({ id }) =>
      factColumns(id)
        .filter((column) => !factWording(id, column.key))
        .map((column) => `${id} ${column.key}`)
    );
    expect(missing).toEqual([]);
  });

  test('counts agree with their noun', () => {
    const outputs = factWording('controllers', 'outputs.count')!;
    expect([outputs('1'), outputs('16')]).toEqual(['1 output', '16 outputs']);
  });

  test('ordinary words are lowercase, abbreviations are not', () => {
    expect(factWording('pattern-drivers', 'kind')!('Live / VJ, Sequencer')).toBe(
      'live / VJ, sequencer'
    );
    expect(factWording('commercial-systems', 'pricing.tier')!('Plug and play')).toBe(
      'plug and play'
    );
  });

  test('units stand apart from their numbers', () => {
    expect(spacedUnits('3.5-7.5V')).toBe('3.5-7.5 V');
    expect(spacedUnits('256MB,512MB')).toBe('256 MB, 512 MB');
  });
});

describe('entry descriptions', () => {
  const describeEntry = (entry: BaseEntry) => entrySeo(pixels, entry).description;

  test('are sentences', () => {
    expect(describeEntry(pixel)).toBe(
      'Test LED is an addressable LED by Acme: 12 V LEDs, 5 V logic, 8-bit color. Specs, links, and compatible parts.'
    );
  });

  test('name no maker when nobody knows one', () => {
    for (const creator of ['Unknown', 'Generic', undefined])
      expect(describeEntry({ ...pixel, creator } as BaseEntry)).toStartWith(
        'Test LED is an addressable LED: 12 V LEDs'
      );
  });

  test('do not repeat a maker the name starts with', () => {
    const named = { ...pixel, name: 'Acme Test LED', creator: 'ACME' } as BaseEntry;
    expect(describeEntry(named)).toStartWith('Acme Test LED is an addressable LED: 12 V LEDs');
    // Only whole words count
    const other = { ...pixel, name: 'Acmeon LED' } as BaseEntry;
    expect(describeEntry(other)).toStartWith('Acmeon LED is an addressable LED by Acme:');
  });

  test('name several makers as a list, and a company by its full name', () => {
    const by = (creator: string) => describeEntry({ ...pixel, creator } as BaseEntry);
    expect(by('Ann, Bo, community')).toContain(' by Ann, Bo, and the community:');
    expect(by('Ann, community')).toContain(' by Ann and the community:');
    expect(by('Acme, Inc.')).toContain(' by Acme, Inc.:');
  });

  test('say which kind of fuse part it is, once', () => {
    const fuses = CATEGORIES.find((c) => c.id === 'fuses')!;
    for (const entry of loadCategoryData('fuses')) {
      const { description } = entrySeo(fuses, entry);
      const what = { fuse: 'a fuse', holder: 'a fuse holder', block: 'a fuse block' }[
        String(entry.kind)
      ];
      expect(description).toMatch(new RegExp(` is ${what}( by [^:]+)?[:.]`));
      expect(description).not.toMatch(/[:,] (fuse|holder|fuse block)[,.]/);
    }
  });

  test('fit in a search result, for the longest names too', () => {
    for (const category of CATEGORIES) {
      const longest = [...loadCategoryData(category.id)]
        .sort((a, b) => b.name.length - a.name.length)
        .slice(0, 5);
      for (const entry of longest) {
        const { description } = entrySeo(category, entry);
        expect(description.length, description).toBeLessThanOrEqual(160);
      }
    }
  });
});
