/** The pixel sizes of an entry's committed originals, read from their headers. */

import { dirname, resolve } from 'path';
import sharp from 'sharp';
import { getDatabasePath } from './data';
import { entryImages, type PixelSize } from './images';
import type { BaseEntry } from './types';

export async function entryImageSizes(
  categoryId: string,
  entry: BaseEntry
): Promise<Record<string, PixelSize>> {
  const dir = resolve(dirname(getDatabasePath()), 'public', 'database-images', categoryId);
  const sizes = await Promise.all(
    entryImages(entry as Record<string, unknown>).map(async ({ file }) => {
      const { width, height } = await sharp(resolve(dir, file)).metadata();
      return [file, { width, height }] as const;
    })
  );
  return Object.fromEntries(sizes);
}
