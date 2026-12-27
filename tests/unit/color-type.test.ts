import { describe, expect, test } from 'bun:test';
import { colorType } from '../../app/lib/data';
import type { BaseEntry } from '../../app/lib/types';

const type = (fields: object) => colorType({ id: 'x', name: 'X', ...fields } as BaseEntry);

describe('colorType', () => {
  test('a pixel says it with its channel order', () => {
    expect(type({ color: { order: 'GRB' } })).toBe('RGB');
    expect(type({ color: { order: 'GRBW' } })).toBe('RGBW');
  });

  test('a chip with its outputs, unless it drives several pixels', () => {
    expect(type({ data: { channels: 3 } })).toBe('RGB');
    expect(type({ data: { channels: 4 } })).toBe('RGBW');
    expect(type({ data: { channels: 5 } })).toBe('RGBCCT');
    expect(type({ data: { channels: 12 } })).toBeNull();
  });

  test('a protocol with a white channel settles it', () => {
    expect(type({ data: { protocol: 'ws2811-rgbw' } })).toBe('RGBW');
    // Three channels need not be red, green, and blue
    expect(type({ data: { protocol: 'ws2811', pixel_size_bits: 24 } })).toBeNull();
  });
});
