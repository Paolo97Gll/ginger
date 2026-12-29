import type { EclipseRecord } from '../data/eclipses';
import { decimalYear, deltaT as engineDeltaT, sunPosition } from '../engine';
import { goldenMinimum } from '../engine/geo';
import { checkPlace, elevationAt } from '../engine/sun';
import { coverage, horizonThreshold, LocalGeometry, recordEpochMs } from './geometry';
import type { CircumstancesOptions, Contact, ContactType, EclipseCircumstances, EclipseKind } from './types';

const DEG = Math.PI / 180;
const MS_PER_HOUR = 3_600_000;
/** Hours beyond the validity window in which contacts are still searched (extrapolated polynomials). */
const EXTRAPOLATION = 1;
/** Step of the scan for the maximum, in hours (the distance of the centres is smooth over much longer scales). */
const SCAN_STEP = 0.1;
const BISECTION_STEPS = 40;
/** Number of intervals of the Sun elevation scan between the first and the last contact. */
const SUN_SCAN_INTERVALS = 8;

/**
 * Rough uncertainty in seconds of the predicted contact times for a year: 1 s in the near term (shadow model, lunar
 * limb and Earth orientation, dominated by the unpredictable rotation of the Earth), growing quadratically with the
 * distance from 2026 as Delta T drifts away from its extrapolation (12 s in 2100, about a minute in 2200). Beyond
 * 2100 the data are indicative only.
 *
 * @param year decimal year
 */
export function timingUncertaintySeconds(year: number): number {
  const years = Math.max(0, year - 2026);
  return 1 + 0.002 * years * years;
}

/** Default Delta T of a record: the solar engine's forecast at the date of the eclipse. */
export function defaultDeltaT(record: EclipseRecord): number {
  return engineDeltaT(decimalYear(recordEpochMs(record)));
}

/** Root of `f` between `a` (f > 0) and `b` (f < 0) by bisection. */
function bisect(f: (t: number) => number, a: number, b: number, steps = BISECTION_STEPS): number {
  let lo = a;
  let hi = b;
  for (let i = 0; i < steps; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Local circumstances of an eclipse: contacts, maximum, magnitude, obscuration and visibility, for a place on the
 * Earth (WGS84, observer elevation included). Times are computed in TT and converted to UT with `deltaT`.
 * Contacts are solved by bisection on the shadow-radius functions of the Besselian elements (Meeus, "Astronomical
 * Algorithms" chapter 54), never by a fixed-step scan; only the maximum uses a coarse scan to bracket it.
 *
 * Contacts beyond the validity window of the polynomials (3 h around the reference time) are not extrapolated: they
 * are clamped to the window edge and flagged `clamped`.
 */
export function localCircumstances(
  record: EclipseRecord,
  placeInput: { latitude: number; longitude: number; elevation?: number },
  options: CircumstancesOptions = {},
): EclipseCircumstances {
  const checked = checkPlace(placeInput);
  const place = { latitude: checked.latitude, longitude: checked.longitude, elevation: checked.elevation };
  const dT = options.deltaT !== undefined && Number.isFinite(options.deltaT) ? options.deltaT : defaultDeltaT(record);
  const base = recordEpochMs(record);
  const uncertaintySeconds = timingUncertaintySeconds(decimalYear(base));
  const geo = new LocalGeometry(record, place.latitude, place.longitude, place.elevation, dT);
  const toMs = (t: number): number => base + t * MS_PER_HOUR - dT * 1000;

  const none = (kind: EclipseKind = 'none'): EclipseCircumstances => ({
    place,
    deltaT: dT,
    uncertaintySeconds,
    kind,
    visible: false,
    c1: null,
    c2: null,
    max: null,
    c3: null,
    c4: null,
    magnitude: 0,
    obscuration: 0,
    partialDuration: 0,
    centralDuration: 0,
    sunrise: null,
    sunset: null,
    record,
  });

  const distance = (t: number): number => {
    geo.update(t);
    return geo.distance;
  };
  const outsidePenumbra = (t: number): number => {
    geo.update(t);
    return geo.distance - geo.penumbra;
  };
  const outsideUmbra = (t: number): number => {
    geo.update(t);
    return geo.distance - Math.abs(geo.umbra);
  };

  // Greatest eclipse: coarse scan, then golden section around the best sample.
  const { tmin, tmax } = record;
  const steps = Math.max(2, Math.ceil((tmax - tmin) / SCAN_STEP));
  const step = (tmax - tmin) / steps;
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i <= steps; i++) {
    const dist = distance(tmin + i * step);
    if (dist < bestDistance) {
      bestDistance = dist;
      best = i;
    }
  }
  const tMax = goldenMinimum(distance, tmin + Math.max(0, best - 1) * step, tmin + Math.min(steps, best + 1) * step);
  geo.update(tMax);
  if (!(geo.distance < geo.penumbra)) return none();
  const maxCoverage = coverage(geo.distance, geo.penumbra, geo.umbra);
  const central = geo.distance < Math.abs(geo.umbra);
  const kind: EclipseKind = central ? (geo.umbra < 0 ? 'total' : 'annular') : 'partial';

  // The contacts of a place near the edge of the penumbra can fall just outside the window: the polynomials are
  // extrapolated for up to an hour there (flagged), beyond that the contact is clamped (flagged).
  const lo = tmin - EXTRAPOLATION;
  const hi = tmax + EXTRAPOLATION;
  const times = new Map<ContactType, { t: number; clamped: boolean }>();
  times.set('max', { t: tMax, clamped: tMax <= tmin || tMax >= tmax });
  const addPair = (f: (t: number) => number, first: ContactType, last: ContactType): void => {
    const startClamped = f(lo) <= 0;
    const endClamped = f(hi) <= 0;
    times.set(first, { t: startClamped ? lo : bisect(f, lo, tMax), clamped: startClamped });
    times.set(last, { t: endClamped ? hi : bisect((t) => -f(t), tMax, hi), clamped: endClamped });
  };
  addPair(outsidePenumbra, 'c1', 'c4');
  if (central) addPair(outsideUmbra, 'c2', 'c3');

  const sinLat = Math.sin(place.latitude * DEG);
  const cosLat = Math.cos(place.latitude * DEG);
  const threshold = horizonThreshold(place.elevation);
  const elevation = (ms: number): number => elevationAt(ms, sinLat, cosLat, place.longitude);

  const contact = (type: ContactType): Contact | null => {
    const entry = times.get(type);
    if (!entry) return null;
    const time = toMs(entry.t);
    geo.update(entry.t);
    const angles = geo.angles();
    // At the internal contacts of a total eclipse the limbs touch on the side opposite to the Moon's displacement.
    const flip = type === 'c2' || type === 'c3' ? (geo.umbra < 0 ? Math.PI : 0) : 0;
    const position = angles.moon + flip;
    const sun = sunPosition(time, place);
    return {
      time,
      clamped: entry.clamped,
      extrapolated: entry.t < tmin || entry.t > tmax,
      sun: { azimuth: sun.azimuth, elevation: sun.elevation, apparentElevation: sun.apparentElevation },
      sunUp: sun.elevation > threshold,
      positionAngle: degrees360(position),
      vertexAngle: degrees360(angles.moonVertex + flip),
    };
  };
  const c1 = contact('c1');
  const c4 = contact('c4');
  const c2 = contact('c2');
  const c3 = contact('c3');
  const max = contact('max');

  const horizon = scanHorizon(elevation, c1.time, c4.time, threshold);
  return {
    place,
    deltaT: dT,
    uncertaintySeconds,
    kind,
    visible: horizon.up,
    c1,
    c2,
    max,
    c3,
    c4,
    magnitude: maxCoverage.magnitude,
    obscuration: maxCoverage.obscuration,
    partialDuration: (c4.time - c1.time) / 1000,
    centralDuration: c2 && c3 ? (c3.time - c2.time) / 1000 : 0,
    sunrise: horizon.sunrise,
    sunset: horizon.sunset,
    record,
  };
}

/** Angle in radians to degrees in [0, 360). */
function degrees360(radians: number): number {
  const d = (radians / DEG) % 360;
  const r = d < 0 ? d + 360 : d;
  return r >= 360 ? 0 : r;
}

/**
 * Looks for the Sun above `threshold` between two instants: whether it is up at some time, and the horizon crossings.
 * The elevation is a smooth, single-peaked arc over a few hours, so a short scan plus a golden-section peak search
 * when the scan only just misses the horizon is exact.
 */
function scanHorizon(
  elevation: (ms: number) => number,
  from: number,
  to: number,
  threshold: number,
): { up: boolean; sunrise: number | null; sunset: number | null } {
  const n = SUN_SCAN_INTERVALS;
  const dt = (to - from) / n;
  const values: number[] = [];
  let up = false;
  let sunrise: number | null = null;
  let sunset: number | null = null;
  let peak = 0;
  for (let i = 0; i <= n; i++) {
    const value = elevation(from + i * dt) - threshold;
    values.push(value);
    if (value > values[peak]) peak = i;
    if (value > 0) up = true;
    if (i > 0 && values[i - 1] > 0 !== value > 0) {
      const a = from + (i - 1) * dt;
      const b = from + i * dt;
      if (value > 0) sunrise = bisect((ms) => -(elevation(ms) - threshold), a, b, 30);
      else sunset = bisect((ms) => elevation(ms) - threshold, a, b, 30);
    }
  }
  if (!up && values[peak] > -0.3 && dt > 0) {
    // Narrow arc that may peak between two samples.
    const top = goldenMinimum(
      (ms) => -elevation(ms),
      from + Math.max(0, peak - 1) * dt,
      from + Math.min(n, peak + 1) * dt,
      30,
    );
    up = elevation(top) > threshold;
  }
  return { up, sunrise, sunset };
}

/** Phase of an eclipse at an instant, see {@link EclipseState}. */
export type EclipsePhase = 'none' | 'before' | 'partial' | 'central' | 'after';

/** State of an eclipse at an instant for the place of its circumstances. */
export interface EclipseState {
  /**
   * `none`: no eclipse at the place; `before` the first contact; `partial` between C1 and C2 or C3 and C4 (the whole of
   * C1 to C4 when there is no central phase); `central` between C2 and C3 (total or annular, by `kind`); `after`.
   */
  phase: EclipsePhase;
  /** Magnitude at the instant; 0 outside C1 to C4. Computed from the elements at that instant. */
  magnitude: number;
  /** Obscuration at the instant; 0 outside C1 to C4. */
  obscuration: number;
  /** Fraction of the C1 to C4 interval elapsed, in [0, 1]. */
  progress: number;
  /** Geometric elevation of the Sun's centre in degrees. */
  sunElevation: number;
  /** True when the Sun is above the horizon of the place. */
  sunUp: boolean;
  /** First future contact or maximum (equal or later than the instant). */
  next: { type: ContactType; time: number } | null;
  /** Last past contact or maximum, with the milliseconds elapsed since. */
  last: { type: ContactType; time: number; elapsed: number } | null;
}

/** The contacts in the order they happen. */
export const CONTACT_ORDER: ContactType[] = ['c1', 'c2', 'max', 'c3', 'c4'];

/**
 * State of the eclipse at `nowMs` for the place of `circumstances`. Allocation light and free of root finding, cheap
 * enough to call once per second.
 */
export function eclipseStateAt(circumstances: EclipseCircumstances, nowMs: number): EclipseState {
  const { c1, c4, place } = circumstances;
  const sunElevation = elevationAt(
    nowMs,
    Math.sin(place.latitude * DEG),
    Math.cos(place.latitude * DEG),
    place.longitude,
  );
  const sunUp = sunElevation > horizonThreshold(place.elevation);
  if (circumstances.kind === 'none' || !c1 || !c4) {
    return { phase: 'none', magnitude: 0, obscuration: 0, progress: 0, sunElevation, sunUp, next: null, last: null };
  }

  let next: EclipseState['next'] = null;
  let last: EclipseState['last'] = null;
  for (const type of CONTACT_ORDER) {
    const contact = circumstances[type];
    if (!contact) continue;
    if (contact.time >= nowMs) {
      next ??= { type, time: contact.time };
    } else {
      last = { type, time: contact.time, elapsed: nowMs - contact.time };
    }
  }

  let phase: EclipsePhase;
  if (nowMs < c1.time) phase = 'before';
  else if (nowMs > c4.time) phase = 'after';
  else if (circumstances.c2 && circumstances.c3 && nowMs >= circumstances.c2.time && nowMs <= circumstances.c3.time)
    phase = 'central';
  else phase = 'partial';

  let magnitude = 0;
  let obscuration = 0;
  if (phase === 'partial' || phase === 'central') {
    const base = recordEpochMs(circumstances.record);
    const t = (nowMs + circumstances.deltaT * 1000 - base) / MS_PER_HOUR;
    const geo = new LocalGeometry(
      circumstances.record,
      place.latitude,
      place.longitude,
      place.elevation,
      circumstances.deltaT,
    );
    geo.update(t);
    ({ magnitude, obscuration } = coverage(geo.distance, geo.penumbra, geo.umbra));
  }
  const progress = Math.max(0, Math.min(1, (nowMs - c1.time) / (c4.time - c1.time)));
  return { phase, magnitude, obscuration, progress, sunElevation, sunUp, next, last };
}

/** What a place actually sees of an eclipse, with the Sun above the horizon. */
export interface VisibleMaximum {
  /** `total` or `annular` only when part of the central phase is above the horizon. */
  kind: EclipseKind;
  magnitude: number;
  obscuration: number;
  /** When the maximum is below the horizon, the instant the values refer to; null for the maximum itself. */
  at: 'sunset' | 'sunrise' | null;
}

/**
 * Greatest eclipse seen with the Sun up: the maximum, or else the values at sunset or sunrise (the larger of the two).
 * An eclipse not visible at all keeps its geometric kind and maximum.
 */
export function visibleMaximum(circumstances: EclipseCircumstances): VisibleMaximum {
  const { kind, visible, magnitude, obscuration, c2, c3, max, sunrise, sunset } = circumstances;
  const hidden = visible && (kind === 'total' || kind === 'annular') && !c2.sunUp && !c3.sunUp;
  let seen: VisibleMaximum = { kind: hidden ? 'partial' : kind, magnitude, obscuration, at: null };
  if (!visible || max.sunUp) return seen;
  let best = -1;
  for (const [at, time] of [
    ['sunset', sunset],
    ['sunrise', sunrise],
  ] as const) {
    if (time === null) continue;
    const state = eclipseStateAt(circumstances, time);
    if (state.magnitude <= best) continue;
    best = state.magnitude;
    seen = { kind: seen.kind, magnitude: state.magnitude, obscuration: state.obscuration, at };
  }
  return seen;
}
