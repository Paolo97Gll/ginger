/*
 * The path of an eclipse on the Earth, from its Besselian elements.
 *
 * The central line is where the shadow axis meets the WGS84 ellipsoid. A limit point is found on the great circle
 * square to the central line, as the farthest point that still sees the eclipse as total or annular with the Sun up:
 * the same geometry as the local circumstances, so the two always agree. Where the shadow runs past the terminator
 * (ends of the path, eclipses with a single limit) the band stops at the horizon.
 */
import type { EclipseRecord } from '../data/eclipses';
import { defaultDeltaT } from './circumstances';
import { LocalGeometry, recordEpochMs, ROTATION_PER_SECOND } from './geometry';
import type { CircumstancesOptions } from './types';

const DEG = Math.PI / 180;
const MS_PER_HOUR = 3_600_000;
const E2 = 0.00669438; // WGS84 eccentricity squared
const EARTH_RADIUS_KM = 6371.0088;
/** Intervals of the central line, denser at the ends where the shadow moves fastest. */
const LINE_STEPS = 180;
/** Half width in hours of the search for the closest approach of the shadow to a point beside the line. */
const APPROACH_HOURS = 1.5;
/** Time step in hours for the local direction of the central line. */
const HEADING_HOURS = 1e-5;
const FIRST_OFFSET_KM = 20;
const MAX_OFFSET_KM = 5000;

/** A point of the Earth: longitude east and geodetic latitude, in degrees. */
export interface GeoPoint {
  longitude: number;
  latitude: number;
}

/** A point of the central line. */
export interface PathPoint extends GeoPoint {
  /** When the shadow axis is there, epoch ms (UT). */
  time: number;
}

/**
 * The path of one eclipse. The longitudes of each line are continuous and may leave ±180. `central`, `north` and
 * `south` have the same length and are empty for partial and non-central eclipses; north and south are the limits to
 * the left and to the right of the motion of the shadow.
 */
export interface EclipsePath {
  /** Greatest eclipse: where the axis passes closest to the centre of the Earth. */
  greatest: PathPoint;
  central: PathPoint[];
  north: GeoPoint[];
  south: GeoPoint[];
}

const polynomial = (c: readonly number[], t: number): number => c.reduceRight((sum, k) => sum * t + k, 0);

const wrap = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** The shadow axis in the frame where the ellipsoid is a unit sphere. */
function axis(record: EclipseRecord, t: number) {
  const d = polynomial(record.d, t) * DEG;
  const rho = Math.sqrt(1 - E2 * Math.cos(d) ** 2);
  const x = polynomial(record.x, t);
  const y = polynomial(record.y, t) / rho;
  return {
    x,
    y,
    /** Squared height of the intersection with the Earth; negative when the axis misses it. */
    b2: 1 - x * x - y * y,
    sinD: Math.sin(d) / rho,
    cosD: (Math.sqrt(1 - E2) * Math.cos(d)) / rho,
  };
}

/** The point of the surface at height `b` (0 on the terminator) under the axis, or towards it. */
function surfacePoint(record: EclipseRecord, t: number, dT: number): PathPoint {
  const a = axis(record, t);
  const off = a.b2 < 0 ? Math.hypot(a.x, a.y) : 1;
  const x = a.x / off;
  const y = a.y / off;
  const b = Math.sqrt(Math.max(0, a.b2));
  const hourAngle = Math.atan2(x, b * a.cosD - y * a.sinD) / DEG;
  const reduced = Math.asin(Math.max(-1, Math.min(1, b * a.sinD + y * a.cosD)));
  return {
    longitude: wrap(hourAngle - polynomial(record.mu, t) + ROTATION_PER_SECOND * dT),
    latitude: Math.atan(Math.tan(reduced) / Math.sqrt(1 - E2)) / DEG,
    time: recordEpochMs(record) + t * MS_PER_HOUR - dT * 1000,
  };
}

/** Minimum of a unimodal function by golden section. */
function argmin(f: (t: number) => number, lo: number, hi: number, steps: number): number {
  const golden = (Math.sqrt(5) - 1) / 2;
  let c = hi - golden * (hi - lo);
  let d = lo + golden * (hi - lo);
  let fc = f(c);
  let fd = f(d);
  for (let i = 0; i < steps; i++) {
    if (fc < fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - golden * (hi - lo);
      fc = f(c);
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + golden * (hi - lo);
      fd = f(d);
    }
  }
  return (lo + hi) / 2;
}

/** The point at a distance and bearing (radians from north) along a great circle. */
export function destination(from: GeoPoint, bearing: number, km: number): GeoPoint {
  const lat = from.latitude * DEG;
  const angle = km / EARTH_RADIUS_KM;
  const sin = Math.sin(lat) * Math.cos(angle) + Math.cos(lat) * Math.sin(angle) * Math.cos(bearing);
  const phi = Math.asin(Math.max(-1, Math.min(1, sin)));
  const delta = Math.atan2(Math.sin(bearing) * Math.sin(angle) * Math.cos(lat), Math.cos(angle) - Math.sin(lat) * sin);
  return { longitude: wrap(from.longitude + delta / DEG), latitude: phi / DEG };
}

function bearingBetween(a: GeoPoint, b: GeoPoint): number {
  const dLon = (b.longitude - a.longitude) * DEG;
  return Math.atan2(
    Math.sin(dLon) * Math.cos(b.latitude * DEG),
    Math.cos(a.latitude * DEG) * Math.sin(b.latitude * DEG) -
      Math.sin(a.latitude * DEG) * Math.cos(b.latitude * DEG) * Math.cos(dLon),
  );
}

/** Great-circle distance in km. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const h =
    Math.sin(((b.latitude - a.latitude) * DEG) / 2) ** 2 +
    Math.cos(a.latitude * DEG) * Math.cos(b.latitude * DEG) * Math.sin(((b.longitude - a.longitude) * DEG) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distance in km of a point from a line of closely spaced points. */
export function distanceToLineKm(point: GeoPoint, line: readonly GeoPoint[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const from = distanceKm(a, point);
    const along = bearingBetween(a, point) - bearingBetween(a, b);
    const length = distanceKm(a, b);
    const projected = from * Math.cos(along);
    const distance =
      projected <= 0 ? from : projected >= length ? distanceKm(b, point) : Math.abs(from * Math.sin(along));
    best = Math.min(best, distance);
  }
  return best;
}

/** Whether a point sees the central phase with the Sun up, around time `t`. */
function inBand(record: EclipseRecord, point: GeoPoint, t: number, dT: number): boolean {
  const geo = new LocalGeometry(record, point.latitude, point.longitude, 0, dT);
  const gap = (time: number) => {
    geo.update(time);
    return geo.distance - Math.abs(geo.umbra);
  };
  geo.update(argmin(gap, t - APPROACH_HOURS, t + APPROACH_HOURS, 24));
  const lat = point.latitude * DEG;
  const sunUp =
    Math.sin(lat) * Math.sin(geo.declination) + Math.cos(lat) * Math.cos(geo.declination) * Math.cos(geo.hourAngle) >=
    0;
  return sunUp && geo.distance <= Math.abs(geo.umbra);
}

/** The edge of the band from a central point along a bearing. */
function limit(record: EclipseRecord, centre: PathPoint, t: number, bearing: number, dT: number): GeoPoint {
  let inside = 0;
  let outside = FIRST_OFFSET_KM;
  while (inBand(record, destination(centre, bearing, outside), t, dT)) {
    inside = outside;
    outside *= 1.5;
    if (outside > MAX_OFFSET_KM) break;
  }
  for (let i = 0; i < 16; i++) {
    const mid = (inside + outside) / 2;
    if (inBand(record, destination(centre, bearing, mid), t, dT)) inside = mid;
    else outside = mid;
  }
  return destination(centre, bearing, inside);
}

/** Makes the longitudes of a line continuous, starting near `start`. */
export function unwrap<T extends GeoPoint>(line: T[], start = line[0]?.longitude): T[] {
  let previous = start;
  return line.map((point) => {
    previous += wrap(point.longitude - previous);
    return { ...point, longitude: previous };
  });
}

/** The times between which the axis meets the Earth, null for partial and non-central eclipses. */
function centralInterval(record: EclipseRecord, greatest: number): [number, number] | null {
  const miss = (t: number) => -axis(record, t).b2;
  const best = argmin(miss, greatest - 0.5, greatest + 0.5, 50);
  if (miss(best) >= 0) return null;
  const end = (outside: number) => {
    let inside = best;
    for (let i = 0; i < 50; i++) {
      const mid = (inside + outside) / 2;
      if (miss(mid) < 0) inside = mid;
      else outside = mid;
    }
    return inside;
  };
  return [end(record.tmin - 1), end(record.tmax + 1)];
}

/** Greatest eclipse, central line and limits of an eclipse. */
export function eclipsePath(record: EclipseRecord, options: CircumstancesOptions = {}): EclipsePath {
  const dT = options.deltaT ?? defaultDeltaT(record);
  const tGreatest = record.tdGe / 3600 - record.t0;
  const greatest = surfacePoint(record, tGreatest, dT);
  const interval = record.type.startsWith('P') ? null : centralInterval(record, tGreatest);
  if (!interval) return { greatest, central: [], north: [], south: [] };

  const [first, last] = interval;
  const times = Array.from(
    { length: LINE_STEPS + 1 },
    (_, i) => (first + last) / 2 - ((last - first) / 2) * Math.cos((Math.PI * i) / LINE_STEPS),
  );
  const central = times.map((t) => surfacePoint(record, t, dT));
  const north: GeoPoint[] = [];
  const south: GeoPoint[] = [];
  central.forEach((point, i) => {
    // At the last point the axis leaves the Earth just after, so look backwards and turn around.
    const step = i < LINE_STEPS ? HEADING_HOURS : -HEADING_HOURS;
    const heading = bearingBetween(point, surfacePoint(record, times[i] + step, dT)) + (step < 0 ? Math.PI : 0);
    north.push(limit(record, point, times[i], heading - Math.PI / 2, dT));
    south.push(limit(record, point, times[i], heading + Math.PI / 2, dT));
  });
  const line = unwrap(central);
  return {
    greatest,
    central: line,
    north: unwrap(north, line[0].longitude),
    south: unwrap(south, line[0].longitude),
  };
}
