import { describe, expect, test } from 'bun:test';
import {
  COMPARE_MAX,
  compareHref,
  differingCells,
  entryRef,
  parseCompareParam,
  splitRef,
} from '../../app/lib/compare';

describe('compare refs', () => {
  test('a ref is <category>/<id>', () => {
    expect(entryRef('controllers', 'falcon-f16v4')).toBe('controllers/falcon-f16v4');
    expect(splitRef('controllers/falcon-f16v4')).toEqual({
      category: 'controllers',
      id: 'falcon-f16v4',
    });
    expect(splitRef('controllers')).toBeNull();
    expect(splitRef('/falcon')).toBeNull();
    expect(splitRef('controllers/')).toBeNull();
  });

  test('the URL param keeps order and drops junk, repeats and extras', () => {
    expect(parseCompareParam('pixels/ws2812, pixels/sk6812')).toEqual([
      'pixels/ws2812',
      'pixels/sk6812',
    ]);
    expect(parseCompareParam('pixels/ws2812,bogus,,pixels/ws2812')).toEqual(['pixels/ws2812']);
    expect(parseCompareParam('a/1,a/2,a/3,a/4,a/5').length).toBe(COMPARE_MAX);
    expect(parseCompareParam(null)).toEqual([]);
    expect(parseCompareParam('')).toEqual([]);
  });

  test('links stay readable and round-trip', () => {
    const refs = ['controllers/falcon-f16v4', 'pixel-ics/ws2811'];
    const href = compareHref(refs);
    expect(href).toBe('/compare?e=controllers/falcon-f16v4,pixel-ics/ws2811');
    expect(parseCompareParam(new URLSearchParams(href.split('?')[1]).get('e'))).toEqual(refs);
    expect(compareHref(refs, true)).toBe(`${href}&same=1`);
    expect(compareHref([])).toBe('/compare');
  });

  test('ids with unusual characters are escaped', () => {
    const href = compareHref(['connectors/jst sm&x']);
    expect(href).toBe('/compare?e=connectors/jst%20sm%26x');
    expect(new URLSearchParams(href.split('?')[1]).get('e')).toBe('connectors/jst sm&x');
  });
});

describe('which cells differ', () => {
  test('case, spaces around and list order are no difference', () => {
    expect(
      differingCells([
        ['Wi-Fi', 'USB'],
        ['usb ', 'wi-fi'],
      ])
    ).toEqual([false, false]);
    expect(differingCells([['16'], ['16'], ['16']])).toEqual([false, false, false]);
    expect(differingCells([[], []])).toEqual([false, false]);
  });

  test('two entries that disagree are both marked, a missing value included', () => {
    expect(differingCells([['5V'], ['12V']])).toEqual([true, true]);
    expect(differingCells([['5V'], []])).toEqual([true, true]);
  });

  test('one item with a comma is not two items', () => {
    expect(differingCells([['a, b'], ['a', 'b']])).toEqual([true, true]);
  });

  test('with a usual value, only the entries that stray from it are marked', () => {
    expect(differingCells([['5V'], ['12V'], ['5V']])).toEqual([false, true, false]);
    expect(differingCells([['5V'], ['5V'], [], ['12V']])).toEqual([false, false, true, true]);
  });

  test('without one, all are', () => {
    expect(differingCells([['5V'], ['12V'], ['24V']])).toEqual([true, true, true]);
    expect(differingCells([['5V'], ['5V'], ['12V'], ['12V']])).toEqual([true, true, true, true]);
  });

  test('a single entry has nothing to differ from', () => {
    expect(differingCells([['5V']])).toEqual([false]);
    expect(differingCells([])).toEqual([]);
  });
});
