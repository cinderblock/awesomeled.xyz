import { describe, expect, test } from 'bun:test';
import { buildTableColumns } from '../../app/components/data/table-columns';
import { fromUSD, perPixelUSD, USD_PER } from '../../app/lib/currency';
import { TIERS, TIER_LABELS, tierRank } from '../../app/lib/tiers';
import type { BaseEntry } from '../../app/lib/types';

describe('fromUSD', () => {
  test('the cheapest price point, whatever it buys', () => {
    const pricing = {
      examples: [
        { item: '25-bulb string', pixels: 25, price: 190 },
        { item: 'Mini string', pixels: 25, price: 124 },
        { item: 'Controller', price: 99 },
      ],
    };
    expect(fromUSD(pricing)).toBe(99);
    // Per pixel only counts examples that say how many pixels they buy
    expect(perPixelUSD(pricing)).toBeCloseTo(124 / 25);
  });

  test('other currencies convert to USD', () => {
    const pricing = { examples: [{ price: { amount: 28, currency: 'EUR' } }] };
    expect(fromUSD(pricing)).toBeCloseTo(28 * USD_PER.EUR);
  });

  test('quote-only systems have no From price', () => {
    expect(fromUSD({ tier: 'full-experience' })).toBeNull();
    expect(fromUSD({ examples: [{ price: 'contact' }] })).toBeNull();
    expect(fromUSD(null)).toBeNull();
  });
});

describe('copies and exports', () => {
  const columns = buildTableColumns('commercial-systems', []);
  const text = (label: string, pricing: object) =>
    columns
      .find((c) => c.label === label)!
      .text({ id: 'x', name: 'X', pricing } as unknown as BaseEntry);

  test('carry the prices the table shows', () => {
    const pricing = {
      tier: 'pro-kit',
      examples: [{ item: '50-dot string', pixels: 50, price: 1055 }],
    };
    expect(text('From', pricing)).toBe('$1,055');
    expect(text('Per Pixel', pricing)).toBe('$21.1');
  });

  test('a system without a public price says so, and has no price per pixel', () => {
    expect(text('From', { tier: 'pro-kit' })).toBe('Quote only');
    expect(text('Per Pixel', { tier: 'pro-kit' })).toBe('');
  });
});

describe('tiers', () => {
  test('sort from parts to full experience; anything else sorts last', () => {
    expect(TIERS.map(tierRank)).toEqual([0, 1, 2, 3]);
    expect(tierRank('$$$')).toBeNull();
    expect(tierRank(undefined)).toBeNull();
  });

  test('every tier has a label', () => {
    for (const t of TIERS) expect(TIER_LABELS[t]).toBeTruthy();
  });
});
