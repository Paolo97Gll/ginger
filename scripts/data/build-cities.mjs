#!/usr/bin/env node
/**
 * Builds `src/data/cities/cities.bin`, the offline city dataset of Ginger, from GeoNames (CC BY 4.0).
 *
 * Usage: node scripts/data/build-cities.mjs [cache-dir]
 *
 * - `cache-dir` must be a new or empty directory OUTSIDE the repository (default: a folder in the OS temp dir). The
 *   downloads are untrusted data: they are only read through `unzip -p` and never executed or extracted.
 * - Downloads `cities15000.zip`, `admin1CodesASCII.txt` and `alternateNamesV2.zip` (about 200 MB, only read to pick the
 *   Italian name of each city) when they are not already in the cache. Requires the `unzip` command.
 * - The output is deterministic: no generation timestamp, the source date is the newest modification date found in
 *   the GeoNames rows.
 *
 * Asset layout (little endian):
 *   magic "GCT1" | u32 header length | header (UTF-8 JSON, padded to 4 bytes) | columns | text blobs
 * Columns, `count` entries each, cities sorted by descending population (so the index is also the popularity rank):
 *   i32 geonameId, i32 lat * 1e4, i32 lon * 1e4, u32 population, i16 elevation (-32768 = unknown),
 *   u16 timezone index, u16 admin1 index, u8 country index (padded to 4 bytes).
 * Text blobs (UTF-8, one line per city, `\n` separated, byte lengths in the header): name, ASCII name (empty when equal
 * to the name), Italian name (empty when missing or equal to the name).
 */
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const DUMP_URL = 'https://download.geonames.org/export/dump/';
const FILES = ['cities15000.zip', 'admin1CodesASCII.txt', 'alternateNamesV2.zip'];
const OUTPUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/data/cities/cities.bin');
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const COORD_SCALE = 1e4;
const NO_ELEVATION = -32768;

/** Throws unless the cache directory is outside the repository and holds nothing but the expected files. */
async function prepareCacheDir(dir) {
  const resolved = path.resolve(dir);
  if (resolved === REPO_ROOT || resolved.startsWith(REPO_ROOT + path.sep)) {
    throw new Error(`The cache directory must be outside the repository: ${resolved}`);
  }
  await mkdir(resolved, { recursive: true });
  const unexpected = (await readdir(resolved)).filter((name) => !FILES.includes(name));
  if (unexpected.length > 0) {
    throw new Error(`The cache directory must be new or empty (found ${unexpected[0]}): ${resolved}`);
  }
  return resolved;
}

/** Downloads a GeoNames dump file into the cache unless already there. */
async function download(name, dir) {
  const target = path.join(dir, name);
  try {
    await stat(target);
    return target;
  } catch {
    // Not cached yet.
  }
  console.log(`Downloading ${name}...`);
  const response = await fetch(DUMP_URL + name);
  if (!response.ok) throw new Error(`Download of ${name} failed: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
  return target;
}

/** Streams the lines of a file inside a zip archive using `unzip -p` (nothing is extracted to disk). */
async function* zipLines(zipPath, entry) {
  const child = spawn('unzip', ['-p', zipPath, entry], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`unzip exited with code ${code}`))));
  });
  for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) yield line;
  await exited;
}

/** Reads the admin1 code (`CC.NN`) to ASCII name table. */
async function readAdmin1(file) {
  const names = new Map();
  for (const line of (await readFile(file, 'utf8')).split('\n')) {
    const [code, , ascii] = line.split('\t');
    if (code && ascii) names.set(code, ascii);
  }
  return names;
}

/** Parses `cities15000.txt` into city records. */
async function readCities(zipPath) {
  const cities = [];
  for await (const line of zipLines(zipPath, 'cities15000.txt')) {
    if (!line) continue;
    const f = line.split('\t');
    if (f.length < 19) throw new Error(`Unexpected cities15000 row: ${line.slice(0, 80)}`);
    const dem = f[16] === '' ? NaN : Number(f[16]);
    const elevation = f[15] !== '' ? Number(f[15]) : dem > -9999 ? dem : NaN;
    cities.push({
      id: Number(f[0]),
      name: clean(f[1]),
      ascii: clean(f[2]),
      lat: Number(f[4]),
      lon: Number(f[5]),
      country: f[8],
      admin1Code: f[10],
      population: Number(f[14]),
      elevation: Number.isFinite(elevation) ? Math.round(elevation) : NO_ELEVATION,
      timezone: f[17],
      modified: f[18],
      italian: '',
    });
  }
  return cities;
}

/** Removes characters that would break the text blobs. */
function clean(text) {
  return text.replace(/[\t\n\r]/g, ' ').trim();
}

/** Picks the Italian name of every city from alternateNamesV2 (preferred, then non-short, then oldest entry). */
async function addItalianNames(cities, zipPath) {
  const byId = new Map(cities.map((city) => [String(city.id), city]));
  const best = new Map();
  for await (const line of zipLines(zipPath, 'alternateNamesV2.txt')) {
    const f = line.split('\t');
    if (f[2] !== 'it' || !byId.has(f[1]) || f[6] === '1' || f[7] === '1') continue;
    const score = (f[4] === '1' ? 2 : 0) + (f[5] === '1' ? 0 : 1);
    const order = Number(f[0]);
    const current = best.get(f[1]);
    if (!current || score > current.score || (score === current.score && order < current.order)) {
      best.set(f[1], { score, order, name: clean(f[3]) });
    }
  }
  for (const [id, { name }] of best) {
    const city = byId.get(id);
    if (name && name !== city.name) city.italian = name;
  }
}

/** Deduplicates values into a table and returns the index lookup. */
function tableOf(values) {
  const table = [...new Set(values)].sort();
  return { table, index: new Map(table.map((value, i) => [value, i])) };
}

/** Pads a length up to the next multiple of 4. */
function pad4(length) {
  return (length + 3) & ~3;
}

/** Serializes the cities into the binary asset. */
function encode(cities, admin1Names, sourceDate) {
  const countries = tableOf(cities.map((c) => c.country));
  const timezones = tableOf(cities.map((c) => c.timezone));
  const admin1Labels = cities.map((c) => admin1Names.get(`${c.country}.${c.admin1Code}`) ?? '');
  const admin1 = tableOf(['', ...admin1Labels]);
  if (countries.table.length > 255 || timezones.table.length > 65535 || admin1.table.length > 65535) {
    throw new Error('A lookup table is too large for its column type');
  }
  const blob = (values) => Buffer.from(values.join('\n'), 'utf8');
  const blobs = [
    blob(cities.map((c) => c.name)),
    blob(cities.map((c) => (c.ascii === c.name ? '' : c.ascii))),
    blob(cities.map((c) => c.italian)),
  ];
  const header = Buffer.from(
    JSON.stringify({
      format: 1,
      count: cities.length,
      source: `${DUMP_URL}cities15000.zip`,
      sourceAdmin1: `${DUMP_URL}admin1CodesASCII.txt`,
      sourceItalianNames: `${DUMP_URL}alternateNamesV2.zip`,
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      attribution: 'GeoNames, https://www.geonames.org/',
      sourceDate,
      coordScale: COORD_SCALE,
      countries: countries.table,
      timezones: timezones.table,
      admin1: admin1.table,
      blobBytes: blobs.map((b) => b.length),
    }),
    'utf8',
  );
  const n = cities.length;
  const headerEnd = pad4(12 + header.length);
  const sizes = [4 * n, 4 * n, 4 * n, 4 * n, 2 * n, 2 * n, 2 * n, 1 * n].map(pad4);
  const columnsEnd = headerEnd + sizes.reduce((a, b) => a + b, 0);
  const out = Buffer.alloc(columnsEnd + blobs.reduce((a, b) => a + b.length, 0));
  out.write('GCT1', 0, 'latin1');
  out.writeUInt32LE(header.length, 4);
  out.writeUInt32LE(0, 8);
  header.copy(out, 12);
  let offset = headerEnd;
  const writers = [
    (c, o) => out.writeInt32LE(c.id, o),
    (c, o) => out.writeInt32LE(Math.round(c.lat * COORD_SCALE), o),
    (c, o) => out.writeInt32LE(Math.round(c.lon * COORD_SCALE), o),
    (c, o) => out.writeUInt32LE(c.population, o),
    (c, o) => out.writeInt16LE(c.elevation, o),
    (c, o) => out.writeUInt16LE(timezones.index.get(c.timezone), o),
    null,
    (c, o) => out.writeUInt8(countries.index.get(c.country), o),
  ];
  const widths = [4, 4, 4, 4, 2, 2, 2, 1];
  writers.forEach((write, column) => {
    cities.forEach((city, i) => {
      if (column === 6) out.writeUInt16LE(admin1.index.get(admin1Labels[i]), offset + 2 * i);
      else write(city, offset + widths[column] * i);
    });
    offset += sizes[column];
  });
  for (const b of blobs) {
    b.copy(out, offset);
    offset += b.length;
  }
  return out;
}

/** Entry point. */
async function main() {
  const cacheDir = await prepareCacheDir(process.argv[2] ?? path.join(os.tmpdir(), 'ginger-cities-cache'));
  const [citiesZip, admin1File, alternateZip] = await Promise.all(FILES.map((name) => download(name, cacheDir)));
  const cities = await readCities(citiesZip);
  if (cities.length < 20000 || !cities.some((c) => c.name === 'Milan' && c.country === 'IT')) {
    throw new Error(`The cities file does not look right (${cities.length} rows)`);
  }
  await addItalianNames(cities, alternateZip);
  cities.sort((a, b) => b.population - a.population || a.id - b.id);
  const sourceDate = cities.reduce((max, c) => (c.modified > max ? c.modified : max), '');
  const asset = encode(cities, await readAdmin1(admin1File), sourceDate);
  await mkdir(path.dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, asset);
  console.log(
    `${cities.length} cities, ${cities.filter((c) => c.italian).length} Italian names, ${asset.length} bytes`,
  );
}

await main();
