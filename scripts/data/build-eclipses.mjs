#!/usr/bin/env node
/**
 * Builds `src/data/eclipses/eclipses.json`, the Besselian elements of all solar eclipses from 2000 to 2200, from the
 * NASA GSFC bulk catalog (Eclipse Predictions by Fred Espenak, NASA's GSFC; elements provided by Jean Meeus).
 *
 * Usage: node scripts/data/build-eclipses.mjs [cache-dir]
 *
 * - `cache-dir` must be a new or empty directory OUTSIDE the repository (default: a folder in the OS temp dir). The
 *   download is untrusted data: it is only parsed as text, never executed.
 * - Downloads `eclipse_besselian_from_mysqldump2.csv` (about 6 MB) when it is not already in the cache, with a
 *   descriptive User-Agent and a single request.
 * - The output is deterministic: no generation timestamp. Numbers keep the full precision of the source (8 decimals,
 *   trailing zeros dropped); the source uses a leading dot (`.5`, `-.3`), which is parsed here.
 *
 * Asset layout: `{ meta, rows }`, `meta.columns` names the entries of every row (same names as the CSV columns),
 * `td_ge` is converted from `HH:MM:SS` to seconds since 00:00 TD of the calendar date.
 */
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const CSV_NAME = 'besselian.csv';
const CSV_URL = 'https://eclipse.gsfc.nasa.gov/eclipse_besselian_from_mysqldump2.csv';
const USER_AGENT = 'ginger-pwa-build-script (open-source offline eclipse data build; single request)';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUTPUT = path.join(REPO_ROOT, 'src/data/eclipses/eclipses.json');
const FIRST_YEAR = 2000;
const LAST_YEAR = 2200;
const EXPECTED_ROWS = 463;

const COLUMNS = [
  'year',
  'month',
  'day',
  'td_ge',
  'dt',
  'saros',
  'eclipse_type',
  'gamma',
  'magnitude',
  't0',
  ...['x0', 'x1', 'x2', 'x3', 'y0', 'y1', 'y2', 'y3', 'd0', 'd1', 'd2', 'mu0', 'mu1', 'mu2'],
  ...['l10', 'l11', 'l12', 'l20', 'l21', 'l22', 'tan_f1', 'tan_f2', 'tmin', 'tmax'],
];
const TEXT_COLUMNS = new Set(['eclipse_type']);

/** Throws unless the cache directory is outside the repository and holds nothing but the expected file. */
async function prepareCacheDir(dir) {
  const resolved = path.resolve(dir);
  if (resolved === REPO_ROOT || resolved.startsWith(REPO_ROOT + path.sep)) {
    throw new Error(`The cache directory must be outside the repository: ${resolved}`);
  }
  await mkdir(resolved, { recursive: true });
  const unexpected = (await readdir(resolved)).filter((name) => name !== CSV_NAME);
  if (unexpected.length > 0) {
    throw new Error(`The cache directory must be new or empty (found ${unexpected[0]}): ${resolved}`);
  }
  return resolved;
}

/** Downloads the catalog into the cache unless already there. */
async function download(dir) {
  const target = path.join(dir, CSV_NAME);
  try {
    await stat(target);
    return target;
  } catch {
    // Not cached yet.
  }
  console.log(`Downloading ${CSV_URL}...`);
  const response = await fetch(CSV_URL, { headers: { 'User-Agent': USER_AGENT } });
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
  return target;
}

/** Splits a CSV line (double quotes only wrap simple values, no escapes) into raw fields. */
function splitLine(line) {
  return line.split(',').map((field) => field.replace(/^"|"$/g, ''));
}

/** Parses a number that may start with a bare dot (`.5`, `-.3`). */
function parseNumber(text, column) {
  const value = Number(text.replace(/^(-?)\./, '$10.'));
  if (!Number.isFinite(value)) throw new Error(`Invalid number "${text}" in column ${column}`);
  return value;
}

/** Converts `HH:MM:SS` to seconds since midnight. */
function parseClock(text) {
  const match = /^(\d{2}):(\d{2}):(\d{2})$/.exec(text);
  if (!match) throw new Error(`Invalid time "${text}"`);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** Parses the CSV text into rows of the requested columns, for the years of interest. */
function parseCatalog(text) {
  const [headerLine, ...lines] = text.split(/\r?\n/);
  const header = splitLine(headerLine);
  const index = COLUMNS.map((name) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`Column ${name} not found in the catalog`);
    return i;
  });
  const rows = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const fields = splitLine(line);
    const year = Number(fields[header.indexOf('year')]);
    if (year < FIRST_YEAR || year > LAST_YEAR) continue;
    rows.push(
      COLUMNS.map((name, k) => {
        const raw = fields[index[k]];
        if (TEXT_COLUMNS.has(name)) return raw;
        return name === 'td_ge' ? parseClock(raw) : parseNumber(raw, name);
      }),
    );
  }
  const [year, month, day] = [0, 1, 2];
  rows.sort((a, b) => a[year] - b[year] || a[month] - b[month] || a[day] - b[day]);
  return rows;
}

/** Entry point. */
async function main() {
  const cacheDir = await prepareCacheDir(process.argv[2] ?? path.join(os.tmpdir(), 'ginger-eclipses-cache'));
  const rows = parseCatalog(await readFile(await download(cacheDir), 'utf8'));
  if (rows.length !== EXPECTED_ROWS) throw new Error(`Expected ${EXPECTED_ROWS} eclipses, found ${rows.length}`);
  const meta = {
    format: 1,
    source: CSV_URL,
    sourcePage: 'https://eclipse.gsfc.nasa.gov/SEcat5/beselm.html',
    reference:
      'Espenak, F. and Meeus, J., Five Millennium Canon of Solar Eclipses: -1999 to +3000, NASA/TP-2006-214141',
    attribution: "Eclipse Predictions by Fred Espenak (NASA's GSFC)",
    license:
      'Not covered by the MIT license of this repository. NASA: "Permission is freely granted to reproduce this data ' +
      'when accompanied by an acknowledgment". See NOTICE.md.',
    firstYear: FIRST_YEAR,
    lastYear: LAST_YEAR,
    columns: COLUMNS,
  };
  await writeFile(
    OUTPUT,
    `{"meta":${JSON.stringify(meta)},\n"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`,
  );
  console.log(`Wrote ${rows.length} eclipses to ${path.relative(REPO_ROOT, OUTPUT)}`);
}

await main();
