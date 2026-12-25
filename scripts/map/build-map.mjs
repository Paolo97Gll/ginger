// Prepares the offline world map in public/map/ (git-ignored): a Protomaps basemap extract (zoom 0-6) cut into chunks
// below the Cloudflare limit for static files, the main rivers from Natural Earth, and a manifest.
// Needs the go-pmtiles CLI (https://github.com/protomaps/go-pmtiles/releases) on PATH, or its path in PMTILES.
// MAP_BUILD=YYYYMMDD picks a Protomaps daily build (they are kept for a few days only); the latest by default.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { OUTPUT, PART_SIZE } from './config.mjs';

const BUILDS = 'https://build-metadata.protomaps.dev/builds.json';
const RIVERS =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_rivers_lake_centerlines.geojson';
/** Natural Earth rank of the smallest rivers kept (0 is the largest river). */
const RIVER_RANK = 8;
/** Simplification tolerance of the rivers, in degrees (about half a kilometre). */
const TOLERANCE = 0.005;

const cli = process.env.PMTILES || 'pmtiles';
try {
  execFileSync(cli, ['version'], { stdio: 'ignore' });
} catch {
  console.error(
    `The go-pmtiles CLI is needed: "${cli}" cannot be run.\n` +
      'Download it from https://github.com/protomaps/go-pmtiles/releases and put it on PATH, or set PMTILES to its path.',
  );
  process.exit(1);
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

/** Douglas-Peucker on [longitude, latitude] points. */
function simplify(points) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const length = Math.hypot(bx - ax, by - ay);
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const distance = length
      ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
      : Math.hypot(x - ax, y - ay);
    if (distance > far) [far, index] = [distance, i];
  }
  if (far <= TOLERANCE) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, index + 1)).slice(0, -1), ...simplify(points.slice(index))];
}

const line = (points) => simplify(points).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);

async function rivers() {
  const { features } = await download(RIVERS);
  const kept = features
    .filter((f) => f.geometry && f.properties.scalerank <= RIVER_RANK)
    .map(({ geometry, properties }) => ({
      type: 'Feature',
      properties: { min_zoom: properties.min_zoom },
      geometry: {
        type: geometry.type,
        coordinates:
          geometry.type === 'LineString' ? line(geometry.coordinates) : geometry.coordinates.map((part) => line(part)),
      },
    }));
  return Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: kept }));
}

function extract(build, output) {
  execFileSync(cli, ['extract', `https://build.protomaps.com/${build}.pmtiles`, output, '--maxzoom=6'], {
    stdio: 'inherit',
  });
}

const build =
  process.env.MAP_BUILD ||
  (await download(BUILDS))
    .map((b) => b.key)
    .sort()
    .at(-1)
    .replace('.pmtiles', '');
const temporary = await mkdtemp(join(tmpdir(), 'ginger-map-'));
try {
  const archive = join(temporary, 'world.pmtiles');
  extract(build, archive);
  const tiles = await readFile(archive);
  const lines = await rivers();
  // The version names the files, so that a new map never mixes with a cached old one.
  const version = createHash('sha256').update(tiles).update(lines).digest('hex').slice(0, 12);

  await rm(OUTPUT, { recursive: true, force: true });
  await mkdir(OUTPUT, { recursive: true });
  const save = async (file, data) => {
    await writeFile(join(OUTPUT, file), data);
    return { file, size: data.length };
  };
  const parts = [];
  for (let i = 0; i * PART_SIZE < tiles.length; i++) {
    parts.push(await save(`world-${version}.part${i}`, tiles.subarray(i * PART_SIZE, (i + 1) * PART_SIZE)));
  }
  const manifest = { version, build, parts, rivers: await save(`rivers-${version}.geojson`, lines) };
  await save('manifest.json', Buffer.from(JSON.stringify(manifest)));
  const total = tiles.length + lines.length;
  console.log(`Offline map ${version} (build ${build}): ${(total / 2 ** 20).toFixed(1)} MiB in ${OUTPUT}`);
  console.log(`  tiles ${tiles.length} bytes in ${parts.length} parts, rivers ${lines.length} bytes`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
