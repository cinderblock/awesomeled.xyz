import { describe, expect, test } from 'bun:test';
import { asRange, detailRows, isLong } from '../../app/lib/detail-rows';

describe('detailRows', () => {
  test('a note goes with its value, and stays a row when there is none', () => {
    expect(
      detailRows(
        [
          ['supply_voltage', '5V'],
          ['supply_voltage_notes', 'from the internal regulator'],
          ['other_notes', 'on its own'],
        ],
        'electrical'
      )
    ).toEqual([
      {
        key: 'supply_voltage',
        path: 'electrical.supply_voltage',
        value: '5V',
        note: 'from the internal regulator',
      },
      { key: 'other_notes', path: 'electrical.other_notes', value: 'on its own' },
    ]);
  });

  test('parts with labels of their own are not nested', () => {
    const rows = detailRows([['pixels', { max_per_output: 1024, max_total: null }]], 'outputs');
    expect(rows.map((row) => row.path)).toEqual(['outputs.pixels.max_per_output']);
    // An open map keeps its group: "Ethernet" alone doesn't say it is an input
    expect(detailRows([['physical', { Ethernet: 2 }]], 'inputs').map((row) => row.key)).toEqual([
      'physical',
    ]);
  });
});

test('asRange takes limits and their notes, and nothing else', () => {
  expect(asRange({ min: 5, max: 13 })).toEqual({ min: 5, max: 13, notes: [] });
  expect(asRange({ min: '3.5V', min_notes: 'at 5 V' })).toEqual({ min: '3.5V', notes: ['at 5 V'] });
  expect(asRange({ min: 5, max: 13, typical: 12 })).toBeNull();
  expect(asRange({ notes: 'no limits' })).toBeNull();
  expect(asRange('5V')).toBeNull();
});

test('isLong is about sentences, not lists of names or addresses', () => {
  expect(isLong(['GRB', 'RGB'])).toBe(false);
  expect(isLong(['Per-output resettable e-fuses with status in the web UI'])).toBe(true);
  expect(isLong('https://example.com/' + 'x'.repeat(80))).toBe(false);
});
