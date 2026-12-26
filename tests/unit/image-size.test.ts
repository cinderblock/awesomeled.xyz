import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';
import { entryImageSizes } from '../../app/lib/image-size.server';
import { thumbSize } from '../../app/lib/images';
import type { BaseEntry } from '../../app/lib/types';
import { makeThumb } from '../../scripts/thumbs';

const DIR = join('public', 'database-images', 'controllers');

describe('image sizes', () => {
  test('a thumbnail is as big as the page says', async () => {
    for (const file of readdirSync(DIR).slice(0, 8)) {
      const input = readFileSync(join(DIR, file));
      const { width, height } = await sharp(input).metadata();
      for (const size of ['xs', 'md'] as const) {
        const thumb = await sharp(await makeThumb(input, size)).metadata();
        expect(thumbSize({ width, height }, size), `${file} ${size}`).toEqual({
          width: thumb.width,
          height: thumb.height,
        });
      }
    }
  });

  test('a small original is not enlarged', () => {
    expect(thumbSize({ width: 200, height: 100 }, 'md')).toEqual({ width: 200, height: 100 });
  });

  test('every image of an entry has its size', async () => {
    const [first, second] = readdirSync(DIR);
    const entry = { image: first, images: [{ file: second }] } as unknown as BaseEntry;
    const sizes = await entryImageSizes('controllers', entry);
    expect(Object.keys(sizes)).toEqual([first!, second!]);
    expect(sizes[first!]!.width).toBeGreaterThan(0);
  });
});
