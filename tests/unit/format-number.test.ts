import { describe, expect, test } from 'bun:test';
import { formatNumber } from '../../app/lib/format-number';

describe('formatNumber', () => {
  const numbers = [
    0,
    -0,
    7,
    999,
    1000,
    -1234,
    65536,
    1234567,
    2 ** 53,
    0.5,
    1.005,
    1234.5678,
    -0.04,
  ];
  const options = [
    undefined,
    { maximumFractionDigits: 0 },
    { maximumFractionDigits: 2 },
    { minimumFractionDigits: 2, maximumFractionDigits: 4 },
    { maximumSignificantDigits: 3 },
  ];
  test('reads the same as toLocaleString', () => {
    for (const n of [...numbers, NaN, Infinity]) {
      for (const o of options) expect(formatNumber(n, o)).toBe(n.toLocaleString('en-US', o));
    }
  });
});
