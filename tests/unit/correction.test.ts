import { describe, expect, test } from 'bun:test';
import { factCorrectionUrl } from '../../app/lib/correction';

const wrong = (value: unknown) =>
  new URL(
    factCorrectionUrl({ name: 'X', path: '/pixels/x', label: 'Voltage', field: 'power.v', value })
  ).searchParams.get('wrong');

describe('factCorrectionUrl', () => {
  test('fills in the correction form for one fact', () => {
    const url = new URL(
      factCorrectionUrl({
        name: 'Falcon F16V4',
        path: '/controllers/falcon-f16v4',
        label: 'Max pixels per output',
        field: 'outputs.pixels.max_per_output',
        value: 1024,
      })
    );
    expect(url.pathname).toBe('/cinderblock/awesomeled.xyz/issues/new');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: '1-correction.yml',
      title: 'Correction: Falcon F16V4, Max pixels per output',
      entry: 'https://awesomeled.xyz/controllers/falcon-f16v4',
      wrong: 'Max pixels per output (outputs.pixels.max_per_output)\nListed now: 1024\nShould be: ',
    });
  });

  test('says what is listed now when that is short', () => {
    const listed = (value: unknown) => /Listed now: (.*)/.exec(wrong(value)!)?.[1];
    expect(listed({ min: 5, max: 24 })).toBe('5 to 24');
    expect(listed({ max: 24, notes: 'a note' })).toBe('up to 24');
    expect(listed({ min: 5 })).toBe('at least 5');
    expect(listed(false)).toBe('no');
    expect(listed(['Art-Net', 'sACN'])).toBe('Art-Net, sACN');
    expect(listed('x'.repeat(81))).toBeUndefined();
    expect(listed({ ref: 'mc-1-5-3-5mm' })).toBeUndefined();
    expect(wrong({ ref: 'mc-1-5-3-5mm' })).toBe('Voltage (power.v)\nShould be: ');
  });
});
