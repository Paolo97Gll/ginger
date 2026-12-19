import {
  CIVIL_ELEVATION,
  type DailyEvents,
  DailyEventsCache,
  endOfLocalDate,
  type EventResult,
  type LocalDate,
  localToInstant,
  type MagicLightWindow,
  nextEvents,
  nextMagicLight,
  startOfLocalDate,
  sunPosition,
  utcOffsetMs,
} from '../engine';
import type { Location } from './types';

const MS_PER_DAY = 86_400_000;
/** A countdown further away than this is not shown: the situation is explained instead (polar day/night, ...). */
export const MAX_COUNTDOWN_MS = 36 * 3_600_000;

/** Shared cache of the daily events of the shown date (the heavy part of the screen is computed once per date). */
export const dailyCache = new DailyEventsCache(32);

/** Cache of the forward searches (polar situations walk up to a year of days; it must not evict the shown date). */
export const searchCache = new DailyEventsCache(400);

/** True for two equal calendar dates. */
export function sameDate(a: LocalDate, b: LocalDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** A day and time of day explored instead of the live clock, both in the wall-clock of the place. */
export interface Exploration {
  date: LocalDate;
  /** Seconds since local midnight. */
  secondOfDay: number;
  /** True once the time has been set by the user (a date alone is not enough to stay in exploration on today). */
  timeTouched: boolean;
}

/** Local time of day of an instant, in seconds since local midnight. */
export function secondOfDayOf(timeMs: number, timeZone: string): number {
  const localMs = timeMs + utcOffsetMs(timeMs, timeZone);
  return Math.floor((((localMs % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / 1000);
}

/**
 * Instant of an exploration in a time zone: the wall-clock is what is kept, so a place change or a clock change does
 * not move it. Clock-change days are 23 or 25 h long: the result is clamped inside the day.
 */
export function explorationInstant(exploration: Exploration, timeZone: string): number {
  const { date, secondOfDay } = exploration;
  const hour = Math.floor(secondOfDay / 3600);
  const minute = Math.floor((secondOfDay % 3600) / 60);
  const instant = localToInstant(date, hour, minute, secondOfDay % 60, timeZone);
  return Math.min(instant, endOfLocalDate(date, timeZone) - 1);
}

/** Search options of the elevation correction setting. */
export interface SolarOptions {
  elevationCorrection: boolean;
}

/** Daily events of a date for a place (memoized in the shared cache). */
export function eventsFor(location: Location, date: LocalDate, options: SolarOptions): DailyEvents {
  return dailyCache.get(location, date, location.timezone, options);
}

/**
 * Sun at an instant: `elevation` is the one a camera or a level would read (with the atmospheric refraction),
 * `geometric` is the one the light phases are defined on.
 */
export function sunAt(location: Location, timeMs: number): { azimuth: number; elevation: number; geometric: number } {
  const position = sunPosition(timeMs, location);
  return { azimuth: position.azimuth, elevation: position.apparentElevation, geometric: position.elevation };
}

/** What the "Light left" tile shows. */
export type LightLeft =
  /** Sun above -6 degrees: countdown to the next civil dusk. */
  | { kind: 'dusk'; target: number }
  /** Sun below -6 degrees: countdown to the next civil dawn. */
  | { kind: 'dawn'; target: number }
  /** No dusk within the countdown range while the Sun is up (midnight sun, `until` is the dusk when it exists). */
  | { kind: 'midnightSun'; until: number | null }
  /** The Sun sets but it never gets darker than civil twilight (white night). */
  | { kind: 'whiteNight'; until: number | null }
  /** No civil dawn within the countdown range (polar night). */
  | { kind: 'polarNight'; until: number | null };

/** Elevation above which the Sun counts as "up" for the midnight-sun case (the standard sunrise threshold). */
const SUN_UP_ELEVATION = -0.833;

/** Derives the Light left state for an instant (`elevation` is the geometric elevation at `now`). */
export function lightLeftAt(location: Location, now: number, options: SolarOptions): LightLeft {
  const elevation = sunPosition(now, location).elevation;
  const dusk = elevation >= CIVIL_ELEVATION;
  const type = dusk ? 'civilDusk' : 'civilDawn';
  const found = nextEvents(location, location.timezone, now, {
    ...options,
    count: 1,
    types: [type],
    cache: searchCache,
  }).events[0];
  const target = found ? found.time : null;
  if (target !== null && target - now <= MAX_COUNTDOWN_MS) return { kind: dusk ? 'dusk' : 'dawn', target };
  if (!dusk) return { kind: 'polarNight', until: target };
  return { kind: elevation >= SUN_UP_ELEVATION ? 'midnightSun' : 'whiteNight', until: target };
}

/** Instant until which a computed {@link LightLeft} stays valid (it is recomputed afterwards). */
export function lightLeftExpiry(value: LightLeft, now: number): number {
  if (value.kind === 'dusk' || value.kind === 'dawn') return value.target;
  // The explanatory states can change kind (midnight sun, white night) or turn into a countdown: re-check often.
  const countdownStarts = value.until === null ? Infinity : value.until - MAX_COUNTDOWN_MS;
  return Math.min(now + 60_000, countdownStarts);
}

/** What the Magic hours card shows: the windows of the date, or why there are none (and when they come back). */
export type MagicLight =
  { kind: 'windows'; windows: MagicLightWindow[] } | { kind: 'midnightSun' | 'polarNight'; until: number | null };

/**
 * The magic-light windows that start on a local date (a day holds up to four, fewer at high latitudes). A day with
 * none is the Sun staying up or down all day: it says which, and when the next window starts.
 */
export function magicLightOf(location: Location, date: LocalDate, options: SolarOptions): MagicLight {
  const zone = location.timezone;
  const start = startOfLocalDate(date, zone);
  const end = endOfLocalDate(date, zone);
  const windows = nextMagicLight(location, zone, start - 1, { ...options, count: 6, horizonDays: 2 }).events.filter(
    (window) => window.start >= start && window.start < end,
  );
  if (windows.length > 0) return { kind: 'windows', windows };
  const up = eventsFor(location, date, options).noonElevation >= SUN_UP_ELEVATION;
  const next = nextMagicLight(location, zone, end - 1, { ...options, count: 1, cache: searchCache }).events[0];
  return { kind: up ? 'midnightSun' : 'polarNight', until: next?.start ?? null };
}

/** Kind of an absent sunrise/sunset pair. */
export function absenceOf(sunrise: EventResult, sunset: EventResult): 'polarNight' | 'midnightSun' | null {
  if (sunrise.kind === 'time' || sunset.kind === 'time') return null;
  if (sunrise.kind === 'always-below' || sunset.kind === 'always-below') return 'polarNight';
  if (sunrise.kind === 'always-above' || sunset.kind === 'always-above') return 'midnightSun';
  return null;
}
