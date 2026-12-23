import { describe, expect, test } from 'bun:test';
import {
  optionDetail,
  optionsRange,
  optionsSummary,
  optionsText,
  priceOptions,
  sharedForm,
  sharedFormText,
  type PriceOption,
} from '../../app/lib/price-options';
import { fieldNumber, fieldNumbers, priceText } from '../../app/lib/fields';
import { matchesFilter, numericRange, type ModelColumn } from '../../app/lib/table-model';
import type { BaseEntry } from '../../app/lib/types';

const falcon: PriceOption[] = [
  { name: 'Bare board', price: 255, form: 'bare-board' },
  {
    name: 'Ready to run',
    price: 510,
    form: 'ready-to-run',
    includes: 'power supply and enclosure',
  },
];
const boards: PriceOption[] = [
  { name: 'Ethernet', price: 49.99, form: 'bare-board' },
  { name: 'Board antenna', price: 42.49, form: 'bare-board' },
  { name: 'External antenna', price: 45, form: 'bare-board' },
];

describe('price options', () => {
  test('only named rows are versions; quantity tiers and single prices are not', () => {
    expect(priceOptions(falcon)).toHaveLength(2);
    expect(priceOptions([{ qty: 1, price: 0.12 }])).toBeNull();
    expect(priceOptions(255)).toBeNull();
    expect(priceOptions(undefined)).toBeNull();
  });

  test('the range runs cheapest to dearest, whatever the order', () => {
    expect(optionsRange(falcon)).toBe('$255–$510');
    expect(optionsRange(boards)).toBe('$42.49–$49.99');
    expect(optionsRange([{ name: 'A', price: { amount: 150, currency: 'EUR' } }])).toBe('€150');
    expect(optionsRange([{ name: 'A', price: 'contact' }])).toBe('');
    expect(priceText(falcon)).toBe('$255–$510');
  });

  test('a form is said once, and not when the name says it', () => {
    expect(sharedForm(boards)).toBe('bare-board');
    expect(sharedFormText(boards)).toBe('All are bare boards');
    expect(sharedForm(falcon)).toBeNull();
    expect(optionDetail(falcon[0])).toBe('');
    expect(optionDetail(boards[0])).toBe('Bare board');
    expect(optionDetail(boards[0], 'bare-board')).toBe('');
  });

  test('plain text names every version', () => {
    expect(optionsText(falcon)).toBe(
      'Bare board $255; Ready to run $510 (power supply and enclosure)'
    );
    expect(optionsSummary(falcon)).toBe('Bare board · Ready to run');
    expect(optionsSummary(boards)).toBe('3 versions');
  });

  test('sorting uses the cheapest version; a filter matches any of them', () => {
    const field = { kind: 'price' as const, quantity: undefined };
    expect(fieldNumber(field, falcon)).toBe(255);
    expect(fieldNumbers(field, falcon)).toEqual([255, 510]);
    expect(fieldNumbers(field, 40)).toEqual([40]);
    expect(fieldNumbers(field, null)).toEqual([]);

    const price = (item: BaseEntry) => (item as BaseEntry & { price?: unknown }).price;
    const column: ModelColumn = {
      key: 'price',
      filterKind: 'numeric',
      values: () => [],
      number: (item) => fieldNumber(field, price(item)),
      numbers: (item) => fieldNumbers(field, price(item)),
      text: (item) => priceText(price(item)),
      sortKey: (item) => fieldNumber(field, price(item)),
      hasValue: (item) => price(item) != null,
    };
    const row = { id: 'f16', name: 'F16', price: falcon } as unknown as BaseEntry;
    expect(matchesFilter(column, row, { min: 500 })).toBe(true);
    expect(matchesFilter(column, row, { max: 300 })).toBe(true);
    // Between the two versions there is nothing to buy
    expect(matchesFilter(column, row, { min: 300, max: 400 })).toBe(false);
    expect(numericRange(column, [row])).toEqual({ min: 255, max: 510, known: 1 });
  });
});
