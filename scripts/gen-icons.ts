/**
 * Regenerate the site icon set from the vector mark in scripts/icon-art.ts.
 *
 * Emits:
 *   - public/icon.svg              — scalable favicon (crisp at any size)
 *   - public/apple-touch-icon.png  — iOS home screen (180, opaque white, grey nodes)
 *   - public/icon-192.png / -512   — PWA manifest / Android (opaque white)
 * Rendering everything from the shared geometry keeps each size pixel-perfect
 * (no upscaling a 48px source). Dependency-free — see scripts/png.ts.
 *
 * Run: bun scripts/gen-icons.ts
 */
import fs from 'fs';
import { encodePNG } from './png';
import { raster, svg } from './icon-art';

const WHITE: [number, number, number] = [255, 255, 255];
const BLACK: [number, number, number] = [0, 0, 0];
// In dark mode iOS replaces the white background with a near-black one and
// keeps the rest of the art, and a web app cannot supply its own dark icon.
// So the iOS nodes are a mid grey that shows up on both.
const IOS_NODE: [number, number, number] = [0x80, 0x80, 0x80];

fs.writeFileSync('public/icon.svg', svg());
console.log('wrote public/icon.svg');

for (const [name, size, node] of [
  ['apple-touch-icon.png', 180, IOS_NODE],
  ['icon-192.png', 192, BLACK],
  ['icon-512.png', 512, BLACK],
] as const) {
  const px = raster(size, { pad: 0.14, bg: WHITE, node });
  fs.writeFileSync(`public/${name}`, encodePNG(size, size, px));
  console.log(`wrote public/${name} (${size}x${size})`);
}
