import { describe, expect, test } from 'bun:test';
import {
  formatPriceText,
  parsePrice,
  RATES_AS_OF,
  USD_PER,
  usdEquivalent,
} from '../../app/lib/currency';

const inDollars = (value: unknown) => usdEquivalent(parsePrice(value)!);
const asOf = `USD (rate as of ${RATES_AS_OF})`;

describe('usdEquivalent', () => {
  test('whole dollars, or cents for a small amount', () => {
    const euros = Math.round(300 * USD_PER.EUR);
    expect(inDollars('€300')).toBe(`About $${euros} ${asOf}`);
    expect(inDollars('€2')).toBe(`About $${(2 * USD_PER.EUR).toFixed(2)} ${asOf}`);
  });

  test('both ends of a range', () => {
    const [low, high] = [299, 799].map((euros) => Math.round(euros * USD_PER.EUR));
    expect(inDollars({ amount: 299, max: 799, currency: 'EUR' })).toBe(
      `About $${low}–$${high} ${asOf}`
    );
  });

  test('nothing for dollars, a free price, or a currency without a rate', () => {
    expect(inDollars('$25')).toBeNull();
    expect(inDollars('free')).toBeNull();
    expect(inDollars('100 XYZ')).toBeNull();
  });
});

describe('prices paid again and again', () => {
  const text = (value: unknown) => formatPriceText(parsePrice(value)!);

  test('say how often', () => {
    expect(text({ amount: 5.99, per: 'month' })).toBe('$5.99/month');
    expect(text({ amount: 1200, currency: 'EUR', per: 'year' })).toBe('€1,200/year');
  });

  test('a price in words is not a figure', () => {
    for (const words of ['contact', 'Free 1 universe', '39/week +', '330+', '125 - 450']) {
      expect(parsePrice(words)).toBeNull();
    }
    expect(text('free')).toBe('Free');
  });
});
