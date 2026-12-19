// One-off script: renders public/icon.svg to the PNG icons referenced by the manifest.
import { readFile } from 'node:fs/promises';

import sharp from 'sharp';

const svg = await readFile(new URL('../public/icon.svg', import.meta.url));
// The maskable icon keeps the sun inside the 80% safe zone, so it is rendered from a shrunken copy.
const maskableSvg = Buffer.from(
  svg
    .toString()
    .replace('<g id="sun" transform="translate(256 256)">', '<g id="sun" transform="translate(256 256) scale(0.8)">'),
);

const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname;
await sharp(svg).resize(192, 192).png().toFile(out('icon-192.png'));
await sharp(svg).resize(512, 512).png().toFile(out('icon-512.png'));
await sharp(maskableSvg).resize(512, 512).png().toFile(out('icon-maskable-512.png'));
await sharp(svg).resize(180, 180).png().toFile(out('apple-touch-icon.png'));
