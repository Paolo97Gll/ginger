/*
 * Zones of equal maximum obscuration (the fraction of the Sun's area covered, not the magnitude).
 *
 * The value of a point is the largest obscuration it sees with the Sun above the horizon, at sea level. It is sampled
 * on a grid in an azimuthal equidistant plane centred on the greatest eclipse, which has no trouble with the poles or
 * the antimeridian, and the contours are traced with marching squares. Every crossing is found by bisection on the
 * value itself: where the Sun only grazes the horizon the value jumps, and interpolating would misplace the line.
 */
import type { EclipseRecord } from '../data/eclipses';
import { defaultDeltaT } from './circumstances';
import { coverage, horizonThreshold, LocalGeometry } from './geometry';
import { destination, type EclipsePath, eclipsePath, type GeoPoint, unwrap } from './path';
import type { CircumstancesOptions } from './types';

const DEG = Math.PI / 180;
const KM_PER_DEGREE = 111.195;
/** Levels of the contours, in percent of the Sun's area. */
const LEVELS = [0, 25, 50, 75];
/** Value of a point that never has the Sun up: below any other. */
const NEVER = -1;
/** Hours beyond the validity window of the elements in which sunrise and sunset still count, as for the contacts. */
const EXTRAPOLATION = 1;
/** Time step in hours for the velocity of the shadow. */
const VELOCITY_HOURS = 1e-4;
/** Radius of the sampled plane around the greatest eclipse: the penumbra never gets near the antipode. */
const MAX_RADIUS_KM = 175 * KM_PER_DEGREE;
/** Grid step of the first pass, which only finds where the eclipse is. */
const COARSE_KM = 3 * KM_PER_DEGREE;
/** The first pass keeps the points down to this value, so that no zone is cut by the edge of the fine grid. */
const MARGIN = -0.1;
/** Cells of the fine grid along its longer side. */
const CELLS = 140;
const BISECTION_STEPS = 12;

/** A closed contour; the longitudes are continuous and may leave ±180. */
export interface ContourRing {
  /**
   * The first point is repeated at the end, a whole turn away when the ring goes round a pole; such a ring starts at its
   * point nearest to the pole.
   */
  points: GeoPoint[];
  /** The latitude of the pole inside the ring (90 or -90), 0 when there is none. */
  pole: number;
}

/** The zone where the obscuration reaches a level. */
export interface ObscurationContour {
  /** Percent of the Sun's area. */
  level: number;
  rings: ContourRing[];
}

/** The obscuration, or a negative number outside the penumbra (the signed magnitude). */
const obscurationOf = (geo: LocalGeometry): number =>
  geo.distance < geo.penumbra
    ? coverage(geo.distance, geo.penumbra, geo.umbra).obscuration
    : Math.max(NEVER, (geo.penumbra - geo.distance) / (geo.penumbra + geo.umbra));

/** How deep a point is in the umbra or antumbra, in Earth radii; negative outside. */
const depthOf = (geo: LocalGeometry): number => Math.max(NEVER, Math.abs(geo.umbra) - geo.distance);

/**
 * The largest value of `measure` seen at a point, with whether the Sun is up at the maximum: when it is not, the value
 * is the one at sunrise or sunset.
 */
function evaluate(
  record: EclipseRecord,
  point: GeoPoint,
  dT: number,
  measure: (geo: LocalGeometry) => number,
): { value: number; atMaximum: boolean } {
  const geo = new LocalGeometry(record, point.latitude, point.longitude, 0, dT);
  const sinLat = Math.sin(point.latitude * DEG);
  const cosLat = Math.cos(point.latitude * DEG);
  const sinHorizon = Math.sin(horizonThreshold(0) * DEG);

  // Closest approach of the shadow axis: the time at which the separation is square to the relative velocity.
  let t = record.tdGe / 3600 - record.t0;
  for (let i = 0; i < 20; i++) {
    geo.update(t);
    const { u, v } = geo;
    geo.update(t + VELOCITY_HOURS);
    const du = (geo.u - u) / VELOCITY_HOURS;
    const dv = (geo.v - v) / VELOCITY_HOURS;
    const next = Math.max(record.tmin, Math.min(record.tmax, t - (u * du + v * dv) / (du * du + dv * dv)));
    const done = Math.abs(next - t) < 1e-4;
    t = next;
    if (done) break;
  }
  geo.update(t);
  const sun = () =>
    sinLat * Math.sin(geo.declination) + cosLat * Math.cos(geo.declination) * Math.cos(geo.hourAngle) - sinHorizon;
  if (sun() > 0) return { value: measure(geo), atMaximum: true };

  // The value only falls away from the maximum: the best is at the sunrise after it or at the sunset before it.
  const rate = record.mu[1] * DEG;
  const turn = 2 * Math.PI;
  const mod = (angle: number) => ((angle % turn) + turn) % turn;
  let value = NEVER;
  for (const side of [1, -1]) {
    let at = t;
    for (let i = 0; i < 3; i++) {
      geo.update(at);
      const cosRise = (sinHorizon - sinLat * Math.sin(geo.declination)) / (cosLat * Math.cos(geo.declination));
      if (Math.abs(cosRise) > 1) return { value: NEVER, atMaximum: false };
      // Hour angle of the event: negative at sunrise, positive at sunset.
      const ahead = side * (-side * Math.acos(cosRise) - geo.hourAngle);
      // The first step looks for the event on the wanted side, the next ones only refine it.
      at += (side * (i === 0 ? mod(ahead) : mod(ahead + Math.PI) - Math.PI)) / rate;
    }
    if (at < record.tmin - EXTRAPOLATION || at > record.tmax + EXTRAPOLATION) continue;
    geo.update(at);
    value = Math.max(value, measure(geo));
  }
  return { value, atMaximum: false };
}

/**
 * The largest obscuration (0 to 1) seen at a point, at sea level, while the Sun is above the horizon; `atMaximum` is
 * false when the eclipse peaks with the Sun down, and the value is then the one at sunrise or sunset.
 */
export function visibleObscuration(
  record: EclipseRecord,
  point: GeoPoint,
  options: CircumstancesOptions = {},
): { obscuration: number; atMaximum: boolean } {
  const { value, atMaximum } = evaluate(record, point, options.deltaT ?? defaultDeltaT(record), obscurationOf);
  return { obscuration: Math.max(0, value), atMaximum };
}

type Value = (x: number, y: number) => number;

/** A node of the grid: position in the plane (km east and north) and value. */
interface Node {
  x: number;
  y: number;
  value: number;
}

/** The sampled grid, fitted around the eclipse; its border is always outside. */
function sample(value: Value): Node[][] {
  const reach = Math.ceil(MAX_RADIUS_KM / COARSE_KM);
  let [west, east, south, north] = [0, 0, 0, 0];
  for (let j = -reach; j <= reach; j++) {
    for (let i = -reach; i <= reach; i++) {
      const x = i * COARSE_KM;
      const y = j * COARSE_KM;
      if (!(value(x, y) > MARGIN)) continue;
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
  }
  const step = (Math.max(east - west, north - south) + 2 * COARSE_KM) / CELLS;
  // Multiples of the step, so that the greatest eclipse is a node.
  const first = (km: number) => Math.floor((km - COARSE_KM) / step);
  const last = (km: number) => Math.ceil((km + COARSE_KM) / step);
  const grid: Node[][] = [];
  for (let j = first(south); j <= last(north); j++) {
    const row: Node[] = [];
    for (let i = first(west); i <= last(east); i++) {
      const border = i === first(west) || i === last(east) || j === first(south) || j === last(north);
      row.push({ x: i * step, y: j * step, value: border ? NEVER : value(i * step, j * step) });
    }
    grid.push(row);
  }
  return grid;
}

/** Marching squares: the closed contours of a level, with the zone on their left. */
function trace(grid: Node[][], level: number, value: Value): [number, number][][] {
  const width = grid[0].length;
  const points = new Map<number, [number, number]>();
  const next = new Map<number, number>();

  /** The point where the level is crossed between two nodes, and the key of that edge. */
  const crossing = (key: number, a: Node, b: Node): number => {
    if (!points.has(key)) {
      let [inside, outside] = a.value > level ? [a, b] : [b, a];
      for (let i = 0; i < BISECTION_STEPS; i++) {
        const x = (inside.x + outside.x) / 2;
        const y = (inside.y + outside.y) / 2;
        const mid = { x, y, value: value(x, y) };
        if (mid.value > level) inside = mid;
        else outside = mid;
      }
      points.set(key, [(inside.x + outside.x) / 2, (inside.y + outside.y) / 2]);
    }
    return key;
  };

  for (let j = 0; j + 1 < grid.length; j++) {
    for (let i = 0; i + 1 < width; i++) {
      // Corners and edges counterclockwise from the south west.
      const corners = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]];
      const keys = [j * width + i, j * width + i + 1, (j + 1) * width + i, j * width + i].map(
        (node, side) => 2 * node + (side % 2),
      );
      const crossed: { key: number; leaving: boolean }[] = [];
      corners.forEach((a, side) => {
        const b = corners[(side + 1) % 4];
        if (a.value > level !== b.value > level) {
          crossed.push({ key: crossing(keys[side], a, b), leaving: a.value > level });
        }
      });
      if (!crossed.length) continue;
      // With two opposite corners inside, the centre tells whether they are joined.
      const joined =
        crossed.length === 4 && value((corners[0].x + corners[2].x) / 2, (corners[0].y + corners[2].y) / 2) > level;
      crossed.forEach(({ key, leaving }, k) => {
        if (leaving) next.set(key, crossed[(k + (joined || crossed.length === 2 ? 1 : 3)) % crossed.length].key);
      });
    }
  }

  const rings: [number, number][][] = [];
  for (const start of next.keys()) {
    const ring: [number, number][] = [];
    for (let key = start; next.has(key);) {
      ring.push(points.get(key));
      const following = next.get(key);
      next.delete(key);
      key = following;
    }
    if (ring.length > 2) rings.push(ring);
  }
  return rings;
}

/** Whether a point of the plane is inside a ring (even-odd rule). */
function encloses(ring: [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
  }
  return inside;
}

/** The zones where a measure exceeds each level, as closed rings on the Earth. */
function zones(
  record: EclipseRecord,
  centre: GeoPoint,
  dT: number,
  measure: (geo: LocalGeometry) => number,
  levels: number[],
): ContourRing[][] {
  const toPoint = (x: number, y: number): GeoPoint => destination(centre, Math.atan2(x, y), Math.hypot(x, y));
  const value: Value = (x, y) =>
    Math.hypot(x, y) > MAX_RADIUS_KM ? NEVER : evaluate(record, toPoint(x, y), dT, measure).value;
  const grid = sample(value);
  // The north pole in the plane lies on its vertical axis; a ring going round a pole without it holds the south one.
  const northPole = (90 - centre.latitude) * KM_PER_DEGREE;

  return levels.map((level) =>
    trace(grid, level, value).map((ring): ContourRing => {
      const points = ring.map(([x, y]) => toPoint(x, y));
      const closed = (start: number) => unwrap([...points.slice(start), ...points.slice(0, start + 1)]);
      const line = closed(0);
      if (Math.abs(line[line.length - 1].longitude - line[0].longitude) < 180) return { points: line, pole: 0 };
      const pole = encloses(ring, 0, northPole) ? 90 : -90;
      // Starting from the point nearest to the pole, the meridian that closes the zone crosses no other part of it.
      const nearest = points.reduce((best, p, i) => (p.latitude * pole > points[best].latitude * pole ? i : best), 0);
      return { points: closed(nearest), pole };
    }),
  );
}

/** The nested zones of an eclipse, one for each level it reaches, from 0 % up. */
export function obscurationContours(record: EclipseRecord, options: CircumstancesOptions = {}): ObscurationContour[] {
  const dT = options.deltaT ?? defaultDeltaT(record);
  const centre = eclipsePath(record, { deltaT: dT }).greatest;
  const rings = zones(
    record,
    centre,
    dT,
    obscurationOf,
    LEVELS.map((level) => level / 100),
  );
  return LEVELS.map((level, i) => ({ level, rings: rings[i] })).filter((contour) => contour.rings.length);
}

/**
 * The area that sees the total or annular phase with the Sun up, for a central eclipse whose shadow always runs past
 * the edge of the Earth: it has a single limit, and the band drawn between the two sides of the central line would fold
 * over itself. Empty for the other eclipses.
 */
export function grazingBand(
  record: EclipseRecord,
  path: EclipsePath,
  options: CircumstancesOptions = {},
): ContourRing[] {
  if (!path.central.length) return [];
  const dT = options.deltaT ?? defaultDeltaT(record);
  const { latitude, longitude } = path.greatest;
  const geo = new LocalGeometry(record, latitude, longitude, 0, dT);
  geo.update(record.tdGe / 3600 - record.t0);
  // At greatest eclipse the height of the Sun tells how far the axis is from the edge of the Earth.
  const sinAltitude =
    Math.sin(latitude * DEG) * Math.sin(geo.declination) +
    Math.cos(latitude * DEG) * Math.cos(geo.declination) * Math.cos(geo.hourAngle);
  if (Math.sqrt(1 - sinAltitude ** 2) + Math.abs(geo.umbra) < 1) return [];
  return zones(record, path.greatest, dT, depthOf, [0])[0];
}
