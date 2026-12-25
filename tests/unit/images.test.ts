import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';
import { thumbSources, THUMB_SIZES } from '../../app/lib/images';
import { makeThumb } from '../../scripts/thumbs';

describe('thumbnails', () => {
  test('a row picture offers the 80 px file first, and the next size for dense screens', () => {
    expect(thumbSources('pixels', 'ws2812.png')).toEqual({
      sizes: '(max-width: 640px) 56px, 36px',
      srcSet:
        '/database-thumbs/xs/pixels/ws2812.webp 80w, /database-thumbs/sm/pixels/ws2812.webp 240w',
      src: '/database-thumbs/xs/pixels/ws2812.webp',
    });
  });

  test('each size fits its longest edge, and a small original is not blown up', async () => {
    const image = (width: number, height: number) =>
      sharp({ create: { width, height, channels: 3, background: 'red' } })
        .png()
        .toBuffer();
    const wide = await sharp(await makeThumb(await image(1200, 600), 'xs')).metadata();
    expect([wide.width, wide.height]).toEqual([THUMB_SIZES.xs, THUMB_SIZES.xs / 2]);
    const small = await sharp(await makeThumb(await image(50, 60), 'xs')).metadata();
    expect([small.width, small.height]).toEqual([50, 60]);
  });
});
