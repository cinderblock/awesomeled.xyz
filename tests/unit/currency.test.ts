import { describe, expect, test } from 'bun:test';
import { parsePrice, RATES_AS_OF, USD_PER, usdEquivalent } from '../../app/lib/currency';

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
    expect(inDollars('€299-799')).toBe(`About $${low}–$${high} ${asOf}`);
  });

  test('nothing for dollars, a free price, or a currency without a rate', () => {
    expect(inDollars('$25')).toBeNull();
    expect(inDollars('free')).toBeNull();
    expect(inDollars('100 XYZ')).toBeNull();
  });
});
