import { expect, test } from 'bun:test';
import { errorPage, hasMoved } from '../../scripts/check-links';

test('hasMoved ignores changes that keep the same page', () => {
  const page = 'http://www.example.com/shop/Board-1.html';
  expect(hasMoved(page, 'https://example.com/shop/board-1')).toBe(false);
  expect(hasMoved(page, 'https://www.example.com/en-us/shop/board-1/?ref=1')).toBe(false);
  expect(hasMoved('https://example.com/a%20b', 'https://example.com/a b/')).toBe(false);
  expect(hasMoved('https://youtu.be/abc', 'https://www.youtube.com/watch?v=abc')).toBe(false);
  expect(hasMoved('https://github.com/a/b.git', 'https://github.com/a/b')).toBe(false);
  expect(hasMoved('https://example.com', 'https://example.com/store/')).toBe(false);
});

test('hasMoved lets a file keep its name at another host', () => {
  const file = 'https://example.com/docs/board-1_datasheet.pdf';
  expect(hasMoved(file, 'https://files.example.net/9/RP-1-board-1_datasheet.pdf')).toBe(false);
  expect(hasMoved(file, 'https://files.example.net/9/board-1_datasheet_0f3a.pdf')).toBe(false);
  expect(hasMoved(file, 'https://files.example.net/board-2_datasheet.pdf')).toBe(true);
  expect(hasMoved(file, 'https://example.com/products.html')).toBe(true);
});

test('hasMoved notices another page or another site', () => {
  const page = 'https://example.com/products/board-1';
  expect(hasMoved(page, 'https://example.com/product-type/boards')).toBe(true);
  expect(hasMoved(page, 'https://example.net/products/board-1')).toBe(true);
  expect(hasMoved('https://example.com/', 'https://example.net/')).toBe(true);
});

test('errorPage reads the address a failed page leads to', () => {
  const page = 'https://example.com/products/500';
  expect(errorPage(page, 'https://captcha.example.com/captcha.html?srcUrl=x')).toBe('blocked');
  expect(errorPage(page, 'https://example.com/permission/404.html')).toBe('dead');
  expect(errorPage('https://example.com/wire', 'https://example.com/500.html?path=/')).toBe(
    'check'
  );
  expect(errorPage(page, page)).toBeUndefined();
  expect(errorPage(page, 'https://example.com/products/5000')).toBeUndefined();
});
