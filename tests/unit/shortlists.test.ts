import { describe, expect, test } from 'bun:test';
import {
  cleanLists,
  cleanName,
  coverage,
  findByName,
  SHORTLIST_NAME_MAX,
  withItems,
  withoutItems,
  type Shortlist,
} from '../../app/lib/shortlists';

const a = { ref: 'pixels/ws2812', name: 'WS2812' };
const b = { ref: 'pixels/sk6812', name: 'SK6812' };
const lists: Shortlist[] = [
  { id: '1', name: 'Porch, 12 V', items: [a] },
  { id: '2', name: 'Hat', items: [] },
];

describe('shortlist names', () => {
  test('spaces are tidied and length is limited', () => {
    expect(cleanName('  Porch,   12 V ')).toBe('Porch, 12 V');
    expect(cleanName('   ')).toBe('');
    expect(cleanName('x'.repeat(200))).toHaveLength(SHORTLIST_NAME_MAX);
  });

  test('a name is found whatever its case and spacing', () => {
    expect(findByName(lists, ' porch,  12 v')?.id).toBe('1');
    expect(findByName(lists, 'Porch')).toBeUndefined();
  });
});

describe('shortlist entries', () => {
  test('adding goes to one list, at the end, without repeats', () => {
    const next = withItems(lists, '1', [b, a]);
    expect(next[0].items).toEqual([a, b]);
    expect(next[1]).toBe(lists[1]);
    expect(lists[0].items).toEqual([a]);
  });

  test('a list holds more than a comparison does', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ ref: `pixels/p${i}`, name: `P${i}` }));
    expect(withItems(lists, '2', many)[1].items).toHaveLength(50);
  });

  test('removing takes out only what is named', () => {
    expect(withoutItems(withItems(lists, '1', [b]), '1', [a.ref])[0].items).toEqual([b]);
    expect(withoutItems(lists, '2', [a.ref])[0].items).toEqual([a]);
  });

  test('a set can be there in whole, in part, or not at all', () => {
    expect(coverage(lists[0], [a])).toBe('all');
    expect(coverage(lists[0], [a, b])).toBe('some');
    expect(coverage(lists[0], [b])).toBe('none');
    expect(coverage(lists[0], [])).toBe('none');
  });
});

describe('what storage holds', () => {
  test('good lists come back unchanged', () => {
    expect(cleanLists(JSON.parse(JSON.stringify(lists)))).toEqual(lists);
  });

  test('anything else is dropped, and what is good beside it is kept', () => {
    expect(cleanLists(null)).toEqual([]);
    expect(cleanLists({ id: '1' })).toEqual([]);
    expect(
      cleanLists([
        null,
        'junk',
        { id: 3, name: 'No' },
        { id: '4', name: '  ' },
        { id: '5', name: 'Kept', items: [null, a, a, { ref: 'nonsense' }, { ref: b.ref }] },
        { id: '5', name: 'Same id' },
        { id: '6', name: 'No items' },
      ])
    ).toEqual([
      { id: '5', name: 'Kept', items: [a, { ref: b.ref, name: b.ref }] },
      { id: '6', name: 'No items', items: [] },
    ]);
  });
});
