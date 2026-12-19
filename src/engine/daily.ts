import { checkPlace, elevationAt, hourAngleAt } from './sun';
import type { CrossingEventType, EventOptions, EventResult, LocalDate, Place } from './types';
import { endOfLocalDate, startOfLocalDate } from './tz';

/*
 * Daily solar events.
 *
 * Anchoring rule. For a local calendar date the day is anchored to the Sun, not clipped at local midnight:
 *   1. solar noon = the solar transit (hour angle 0) nearest to the middle of the local date;
 *   2. the previous and the next solar midnight (hour angle 180) bound the "solar day" [previous, next];
 *   3. a rising crossing is searched in [previous midnight, noon] and a falling crossing in [noon, next midnight];
 *      when there are several, the one closest to noon is used (the daylight interval that contains noon).
 * Consecutive solar days tile the time axis, so every crossing belongs to exactly one date, and a sunset may fall
 * after the local midnight of its date (the UI derives "+1 d" with `dayOffset`).
 *
 * Each window is sampled on a regular grid; crossings are bracketed on the grid and polished with Illinois
 * regula falsi (bisection fallback) to 0.05 s. Inside a window the elevation is monotonic except within a
 * fraction of a degree from the poles, so one grid is shared by all thresholds.
 */

const MS_PER_DAY = 86_400_000;
const DEG = Math.PI / 180;
/** Standard sunrise/sunset elevation: 34' of refraction plus the 16' semi-diameter of the Sun. */
export const HORIZON_ELEVATION = -0.833;
/** Upper limit of the golden hour, in degrees. */
export const GOLDEN_UPPER_ELEVATION = 6;
/** Boundary between golden and blue hour, in degrees. */
export const GOLDEN_BLUE_ELEVATION = -4;
/** Lower limit of the blue hour (the Sun's centre between -8 and -4 degrees), in degrees. */
export const BLUE_LOWER_ELEVATION = -8;
/** Civil twilight limit, in degrees. Not a light-phase boundary, but still a crossing event (`civilDawn`/`civilDusk`). */
export const CIVIL_ELEVATION = -6;
/** Nautical twilight limit, in degrees. */
export const NAUTICAL_ELEVATION = -12;
/** Astronomical twilight limit, in degrees. */
export const ASTRONOMICAL_ELEVATION = -18;

/** Definition of a crossing event: the elevation threshold and the direction. */
export interface CrossingDefinition {
  type: CrossingEventType;
  /** Elevation of the Sun's centre in degrees; for sunrise/sunset the dip of the horizon is added on top. */
  threshold: number;
  rising: boolean;
}

/**
 * Crossing events in chronological order across a day. Golden hour is the Sun's centre between -4 and +6 degrees,
 * blue hour between -8 and -4 degrees (so `blueHourMorningEnd` is also the start of the morning golden hour).
 * `civilDawn`/`civilDusk` (-6 degrees) fall inside the blue hour and are plain events, not phase boundaries.
 * When the Sun never reaches -8 degrees (white nights) `blueHourMorningStart`/`blueHourEveningEnd` are
 * `always-above`, and the blue hour does not exist that day.
 */
export const CROSSINGS: readonly CrossingDefinition[] = [
  { type: 'astronomicalDawn', threshold: ASTRONOMICAL_ELEVATION, rising: true },
  { type: 'nauticalDawn', threshold: NAUTICAL_ELEVATION, rising: true },
  { type: 'blueHourMorningStart', threshold: BLUE_LOWER_ELEVATION, rising: true },
  { type: 'civilDawn', threshold: CIVIL_ELEVATION, rising: true },
  { type: 'blueHourMorningEnd', threshold: GOLDEN_BLUE_ELEVATION, rising: true },
  { type: 'sunrise', threshold: HORIZON_ELEVATION, rising: true },
  { type: 'goldenHourMorningEnd', threshold: GOLDEN_UPPER_ELEVATION, rising: true },
  { type: 'goldenHourEveningStart', threshold: GOLDEN_UPPER_ELEVATION, rising: false },
  { type: 'sunset', threshold: HORIZON_ELEVATION, rising: false },
  { type: 'blueHourEveningStart', threshold: GOLDEN_BLUE_ELEVATION, rising: false },
  { type: 'civilDusk', threshold: CIVIL_ELEVATION, rising: false },
  { type: 'blueHourEveningEnd', threshold: BLUE_LOWER_ELEVATION, rising: false },
  { type: 'nauticalDusk', threshold: NAUTICAL_ELEVATION, rising: false },
  { type: 'astronomicalDusk', threshold: ASTRONOMICAL_ELEVATION, rising: false },
];

/** Horizon dip in degrees for an observer elevation in metres: 0.0293 times the square root of the elevation. */
export function horizonDip(elevationMetres: number): number {
  return elevationMetres > 0 ? 0.0293 * Math.sqrt(elevationMetres) : 0;
}

/** All events of one solar day for a place, see the anchoring rule in the module documentation. */
export interface DailyEvents {
  date: LocalDate;
  timeZone: string;
  /** Solar midnight before the solar noon (epoch ms). */
  previousSolarMidnight: number;
  /** Solar transit nearest to the middle of the local date (epoch ms). */
  solarNoon: number;
  /** Solar midnight following the solar noon (epoch ms). */
  solarMidnight: number;
  /** Geometric elevation of the Sun's centre at solar noon, in degrees. */
  noonElevation: number;
  /** Geometric elevation of the Sun's centre at the solar midnight, in degrees. */
  midnightElevation: number;
  events: Record<CrossingEventType, EventResult>;
  /** Time the Sun is above the sunrise/sunset horizon within the solar day, in seconds (about 86400 in polar day, 0 in polar night). */
  dayLengthSeconds: number;
}

/** Instant where the hour angle is `target` degrees (0 noon, 180 midnight), nearest to `guess`. */
export function findTransit(guess: number, target: number, longitude: number): number {
  let t = guess;
  for (let i = 0; i < 12; i++) {
    let error = (hourAngleAt(t, longitude) - target) % 360;
    if (error >= 180) error -= 360;
    else if (error < -180) error += 360;
    const dt = (error / 360) * MS_PER_DAY;
    t -= dt;
    if (Math.abs(dt) < 1) break;
  }
  return t;
}

/** Largest supported number of grid intervals per window. */
const MAX_STEPS = 96;
const gridMorning = new Float64Array(MAX_STEPS + 1);
const gridAfternoon = new Float64Array(MAX_STEPS + 1);

/**
 * Time where the elevation equals `target` inside [ta, tb], given the elevations at the ends. Illinois regula
 * falsi for the first iterations, bisection afterwards, so the loop is bounded.
 */
function refine(
  ta: number,
  tb: number,
  ea: number,
  eb: number,
  target: number,
  sinLat: number,
  cosLat: number,
  lon: number,
): number {
  let fa = ea - target;
  let fb = eb - target;
  let side = 0;
  let t = ta;
  for (let i = 0; i < 60; i++) {
    const previous = t;
    t = i < 14 ? (fa * tb - fb * ta) / (fa - fb) : (ta + tb) / 2;
    if (!(t > ta && t < tb)) t = (ta + tb) / 2;
    const ft = elevationAt(t, sinLat, cosLat, lon) - target;
    if (ft === 0 || tb - ta < 20 || Math.abs(t - previous) < 20) return t;
    if (ft * fb > 0) {
      tb = t;
      fb = ft;
      if (side === -1) fa /= 2;
      side = -1;
    } else {
      ta = t;
      fa = ft;
      if (side === 1) fb /= 2;
      side = 1;
    }
  }
  return t;
}

/** Everything a solver needs about the place and the sampling. */
interface Window {
  sinLat: number;
  cosLat: number;
  longitude: number;
  steps: number;
}

/** Samples the elevation on a regular grid over [start, end]. */
function sampleGrid(grid: Float64Array, start: number, end: number, w: Window): void {
  const step = (end - start) / w.steps;
  for (let i = 0; i <= w.steps; i++) grid[i] = elevationAt(start + i * step, w.sinLat, w.cosLat, w.longitude);
}

/**
 * Crossing of `target` in the sampled window starting at `start`, closest to noon: the last rising crossing of the
 * morning window (noon is its end) or the first falling crossing of the afternoon window (noon is its start).
 */
function findInWindow(
  grid: Float64Array,
  start: number,
  end: number,
  target: number,
  rising: boolean,
  w: Window,
): EventResult {
  const n = w.steps;
  const step = (end - start) / n;
  if (rising) {
    for (let i = n - 1; i >= 0; i--) {
      if (grid[i] < target && grid[i + 1] >= target) {
        const time = refine(
          start + i * step,
          start + (i + 1) * step,
          grid[i],
          grid[i + 1],
          target,
          w.sinLat,
          w.cosLat,
          w.longitude,
        );
        return { kind: 'time', time };
      }
    }
    if (grid[n] >= target) return grid[0] >= target ? { kind: 'always-above' } : { kind: 'none' };
    return grid[0] >= target ? { kind: 'none' } : { kind: 'always-below' };
  }
  for (let i = 0; i < n; i++) {
    if (grid[i] >= target && grid[i + 1] < target) {
      const time = refine(
        start + i * step,
        start + (i + 1) * step,
        grid[i],
        grid[i + 1],
        target,
        w.sinLat,
        w.cosLat,
        w.longitude,
      );
      return { kind: 'time', time };
    }
  }
  if (grid[0] >= target) return { kind: 'always-above' };
  return grid[n] >= target ? { kind: 'none' } : { kind: 'always-below' };
}

/** Result of {@link solveSolarDay}. */
interface SolarDaySolution {
  previousMidnight: number;
  noon: number;
  nextMidnight: number;
  noonElevation: number;
  midnightElevation: number;
  results: EventResult[];
}

/**
 * Solves the requested crossings of one solar day. Shared by {@link dailyEvents} and the year batch.
 *
 * @param noonGuess any instant within half a solar day of the wanted transit
 * @param definitions crossings to solve; the thresholds already include the horizon dip
 * @param steps grid intervals per window (at most 96)
 */
export function solveSolarDay(
  latitude: number,
  longitude: number,
  noonGuess: number,
  definitions: readonly CrossingDefinition[],
  steps: number,
): SolarDaySolution {
  const w: Window = {
    sinLat: Math.sin(latitude * DEG),
    cosLat: Math.cos(latitude * DEG),
    longitude,
    steps: Math.min(steps, MAX_STEPS),
  };
  const noon = findTransit(noonGuess, 0, longitude);
  const previousMidnight = findTransit(noon - MS_PER_DAY / 2, 180, longitude);
  const nextMidnight = findTransit(noon + MS_PER_DAY / 2, 180, longitude);
  sampleGrid(gridMorning, previousMidnight, noon, w);
  sampleGrid(gridAfternoon, noon, nextMidnight, w);
  const results = definitions.map((d) =>
    d.rising
      ? findInWindow(gridMorning, previousMidnight, noon, d.threshold, true, w)
      : findInWindow(gridAfternoon, noon, nextMidnight, d.threshold, false, w),
  );
  return {
    previousMidnight,
    noon,
    nextMidnight,
    noonElevation: gridMorning[w.steps],
    midnightElevation: gridAfternoon[w.steps],
    results,
  };
}

/** Crossing definitions with the horizon dip applied to sunrise and sunset. */
export function definitionsFor(elevationMetres: number, options: EventOptions): CrossingDefinition[] {
  const dip = options.elevationCorrection === false ? 0 : horizonDip(elevationMetres);
  return CROSSINGS.map((d) => (d.threshold === HORIZON_ELEVATION ? { ...d, threshold: d.threshold - dip } : d));
}

/** Seconds of daylight within the solar day, from the sunrise and sunset results. */
export function dayLength(
  sunrise: EventResult,
  sunset: EventResult,
  previousMidnight: number,
  nextMidnight: number,
): number {
  if (sunrise.kind === 'time' && sunset.kind === 'time') return Math.max(0, sunset.time - sunrise.time) / 1000;
  if (sunrise.kind === 'time' && sunset.kind === 'always-above') return (nextMidnight - sunrise.time) / 1000;
  if (sunrise.kind === 'always-above' && sunset.kind === 'time') return (sunset.time - previousMidnight) / 1000;
  if (sunrise.kind === 'always-above' && sunset.kind === 'always-above')
    return (nextMidnight - previousMidnight) / 1000;
  return 0;
}

/**
 * Events of a local date for a place: transits, sunrise/sunset, twilights, golden and blue hour boundaries.
 *
 * Pure and deterministic. Typically 130 Sun evaluations. Supported years 1900-2200 (outside it still works, the
 * time scale conversion just gets less certain).
 */
export function dailyEvents(place: Place, date: LocalDate, timeZone: string, options: EventOptions = {}): DailyEvents {
  const { latitude, longitude, elevation } = checkPlace(place);
  const start = startOfLocalDate(date, timeZone);
  const end = endOfLocalDate(date, timeZone);
  const solution = solveSolarDay(latitude, longitude, (start + end) / 2, definitionsFor(elevation, options), 24);
  const events = {} as Record<CrossingEventType, EventResult>;
  CROSSINGS.forEach((d, i) => {
    events[d.type] = solution.results[i];
  });
  return {
    date,
    timeZone,
    previousSolarMidnight: solution.previousMidnight,
    solarNoon: solution.noon,
    solarMidnight: solution.nextMidnight,
    noonElevation: solution.noonElevation,
    midnightElevation: solution.midnightElevation,
    events,
    dayLengthSeconds: dayLength(events.sunrise, events.sunset, solution.previousMidnight, solution.nextMidnight),
  };
}
