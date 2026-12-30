import { expect, test } from 'bun:test';
import { hasMoved } from '../../scripts/check-links';

test('hasMoved ignores changes that keep the same page', () => {
  const page = 'http://www.example.com/shop/Board-1.html';
  expect(hasMoved(page, 'https://example.com/shop/board-1')).toBe(false);
  expect(hasMoved(page, 'https://www.example.com/en-us/shop/board-1/?ref=1')).toBe(false);
  expect(hasMoved('https://example.com/a%20b', 'https://example.com/a b/')).toBe(false);
  expect(hasMoved('https://youtu.be/abc', 'https://www.youtube.com/watch?v=abc')).toBe(false);
});

test('hasMoved notices another page or another site', () => {
  const page = 'https://example.com/products/board-1';
  expect(hasMoved(page, 'https://example.com/product-type/boards')).toBe(true);
  expect(hasMoved(page, 'https://example.net/products/board-1')).toBe(true);
  expect(hasMoved('https://example.com/', 'https://example.net/')).toBe(true);
});
