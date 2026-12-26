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
      'LED 12 V',
      'logic 5 V',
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

  test('units stand apart from their numbers', () => {
    expect(spacedUnits('3.5-7.5V')).toBe('3.5-7.5 V');
    expect(spacedUnits('256MB,512MB')).toBe('256 MB, 512 MB');
  });
});

describe('entry descriptions', () => {
  const describeEntry = (entry: BaseEntry) => entrySeo(pixels, entry).description;

  test('are sentences', () => {
    expect(describeEntry(pixel)).toBe(
      'Test LED is an addressable LED by Acme: LED 12 V, logic 5 V, 8-bit color. Specs, links, and compatible parts.'
    );
  });

  test('name no maker when nobody knows one', () => {
    for (const creator of ['Unknown', 'Generic', undefined])
      expect(describeEntry({ ...pixel, creator } as BaseEntry)).toStartWith(
        'Test LED is an addressable LED: LED 12 V'
      );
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
