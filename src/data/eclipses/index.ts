import asset from './eclipses.json';

/**
 * Besselian elements of one solar eclipse (NASA GSFC catalog, see `NOTICE.md`).
 *
 * Time is TT (Terrestrial Time, "TDT" in the NASA pages). With `t` in hours since `t0`, valid for
 * `tmin <= t <= tmax` (always -3 to +3):
 * `x`, `y` are cubic and `d`, `mu`, `l1`, `l2` quadratic polynomials in `t`, coefficients in ascending powers.
 * `x`, `y`, `l1`, `l2` are in Earth equatorial radii (`l2` is negative for a total eclipse); `d` and `mu` in degrees.
 * `l1` and `l2` already include the lunar radii k1 = 0.272488 (penumbra) and k2 = 0.272281 (umbra), Moon centre of
 * mass. `mu` is the Greenwich hour angle of the shadow axis, referred to ephemeris time: the local hour angle is
 * `mu + east longitude - 0.00417807 * deltaT` (deltaT in seconds).
 */
export interface EclipseRecord {
  /** Calendar date (TT) of the greatest eclipse. */
  year: number;
  month: number;
  day: number;
  /** Time of greatest eclipse in TT, in seconds since 00:00 TT of the date above. */
  tdGe: number;
  /** Delta T in seconds assumed by the catalog (a 2006 forecast: after about 2010 it differs from the engine's). */
  dt: number;
  saros: number;
  /**
   * Raw NASA type. First character: `T` total, `A` annular, `H` hybrid, `P` partial. Optional second character
   * (NASA catalog key): `m` middle eclipse of the Saros series, `n` central with no northern limit, `s` central with
   * no southern limit, `+` non-central with no northern limit, `-` non-central with no southern limit, `2` hybrid
   * beginning total and ending annular, `3` hybrid beginning annular and ending total, `b` first and `e` last eclipse
   * of the Saros series. In 2000-2200 the values are P, A, T, H, Pb, An, Pe, A+, A-, Am, H3, Ts, T+, As, Tm.
   */
  type: string;
  gamma: number;
  magnitude: number;
  /**
   * Reference time of the polynomials, in hours TT since 00:00 TT of the date above; an integer. It is 24 (midnight
   * ending the date) when the catalog gives 0 for an eclipse that peaks just before midnight (9 cases in 2000-2200),
   * so that the greatest eclipse is always within `tmin` to `tmax` hours of `t0`.
   */
  t0: number;
  x: [number, number, number, number];
  y: [number, number, number, number];
  d: [number, number, number];
  mu: [number, number, number];
  l1: [number, number, number];
  l2: [number, number, number];
  /** Tangents of the penumbral and umbral cone half angles (constant). */
  tanF1: number;
  tanF2: number;
  /** Validity of the polynomials in hours relative to `t0`. */
  tmin: number;
  tmax: number;
}

/** Provenance stored inside the asset. */
export interface EclipseDataMeta {
  source: string;
  sourcePage: string;
  reference: string;
  attribution: string;
  license: string;
  firstYear: number;
  lastYear: number;
  columns: string[];
}

type Row = (number | string)[];

const { meta, rows } = asset as unknown as { meta: EclipseDataMeta; rows: Row[] };

/** Attribution and provenance of the eclipse data. */
export const eclipseDataMeta: EclipseDataMeta = meta;

let cache: readonly EclipseRecord[] | undefined;

/** Builds a record from a row, reading the entries by column name. */
function decode(row: Row): EclipseRecord {
  const get = (name: string): number => row[meta.columns.indexOf(name)] as number;
  // The catalog stores t0 = 0 for the next midnight when the eclipse peaks just before it.
  const t0 = get('t0') + 12 < get('td_ge') / 3600 ? 24 : get('t0');
  const poly = <T extends number[]>(prefix: string, length: number): T =>
    Array.from({ length }, (_, i) => get(`${prefix}${i}`)) as T;
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    tdGe: get('td_ge'),
    dt: get('dt'),
    saros: get('saros'),
    type: row[meta.columns.indexOf('eclipse_type')] as string,
    gamma: get('gamma'),
    magnitude: get('magnitude'),
    t0,
    x: poly('x', 4),
    y: poly('y', 4),
    d: poly('d', 3),
    mu: poly('mu', 3),
    l1: poly('l1', 3),
    l2: poly('l2', 3),
    tanF1: get('tan_f1'),
    tanF2: get('tan_f2'),
    tmin: get('tmin'),
    tmax: get('tmax'),
  };
}

/** All eclipses from 2000 to 2200 in chronological order; decoded on first use. */
export function getEclipseRecords(): readonly EclipseRecord[] {
  cache ??= rows.map(decode);
  return cache;
}
