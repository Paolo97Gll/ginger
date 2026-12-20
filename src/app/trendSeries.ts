import {
  ASTRONOMICAL_ELEVATION,
  CIVIL_ELEVATION,
  type LocalDate,
  NAUTICAL_ELEVATION,
  type SolarYear,
  utcOffsetMs,
  YEAR_STATE,
} from '../engine';

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

/** One day of the yearly trend. Hours are wall-clock hours of the day (they can fall outside 0–24 near the poles). */
export interface TrendDay {
  /** Epoch ms of sunrise and sunset, `null` when the Sun does not cross the horizon that day. */
  sunriseMs: number | null;
  sunsetMs: number | null;
  sunrise: number | null;
  sunset: number | null;
  /** Hours of daylight: the whole solar day with the midnight sun, 0 in the polar night. */
  length: number;
  /** Hours of night (the solar day minus the daylight). */
  night: number;
  /** Epoch ms of solar noon and its wall-clock hour. */
  noonMs: number;
  noon: number;
  /** Epoch ms of the solar midnight that follows the solar noon. */
  midnightMs: number;
  /** The Sun stays above the horizon all day. */
  midnightSun: boolean;
  /** The Sun stays below the horizon all day. */
  polarNight: boolean;
  /** The UTC offset differs from the previous day: daylight saving time changed. */
  jump: boolean;
}

/** Series of a whole year. */
export interface YearTrend {
  year: number;
  days: TrendDay[];
}

/** Builds the per-day series of a year from the solar engine's output. */
export function buildTrend(data: SolarYear): YearTrend {
  const days: TrendDay[] = [];
  let previousOffset = 0;
  for (let i = 0; i < data.days; i++) {
    const midnight = Date.UTC(data.year, 0, 1 + i);
    const hourOf = (ms: number) => (ms + utcOffsetMs(ms, data.timeZone) - midnight) / MS_PER_HOUR;
    const rises = data.sunriseState[i] === YEAR_STATE.time;
    const sets = data.sunsetState[i] === YEAR_STATE.time;
    const midnightSun =
      data.sunriseState[i] === YEAR_STATE.alwaysAbove || data.sunsetState[i] === YEAR_STATE.alwaysAbove;
    const polarNight =
      data.sunriseState[i] === YEAR_STATE.alwaysBelow || data.sunsetState[i] === YEAR_STATE.alwaysBelow;
    const offset = utcOffsetMs(data.noon[i], data.timeZone);
    days.push({
      sunriseMs: rises ? data.sunrise[i] : null,
      sunsetMs: sets ? data.sunset[i] : null,
      sunrise: rises ? hourOf(data.sunrise[i]) : null,
      sunset: sets ? hourOf(data.sunset[i]) : null,
      length: data.dayLength[i] / 3600,
      night: (data.solarDay[i] - data.dayLength[i]) / 3600,
      noonMs: data.noon[i],
      noon: hourOf(data.noon[i]),
      midnightMs: data.noon[i] + (data.solarDay[i] * 1000) / 2,
      midnightSun,
      polarNight,
      jump: i > 0 && offset !== previousOffset,
    });
    previousOffset = offset;
  }
  return { year: data.year, days };
}

/** Index of a date in its year (0 = 1 January), or `null` when the date is in another year. */
export function dayIndexOf(date: LocalDate, year: number): number | null {
  if (date.year !== year) return null;
  return Math.round((Date.UTC(year, date.month - 1, date.day) - Date.UTC(year, 0, 1)) / MS_PER_DAY);
}

/** Calendar date of a day index of a year. */
export function dateOfIndex(year: number, index: number): LocalDate {
  const d = new Date(Date.UTC(year, 0, 1 + index));
  return { year, month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Index of the first day of each month of a year. */
export function monthStarts(year: number): number[] {
  return Array.from({ length: 12 }, (_, m) => Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / MS_PER_DAY));
}

/** Smallest range of multiples of `unit` (an hour by default) holding every value (0–24 when there are none). */
export function hourDomain(values: (number | null)[], unit = 1): [number, number] {
  const valid = values.filter((v): v is number => v !== null);
  if (valid.length === 0) return [0, 24];
  const low = Math.floor(Math.min(...valid) / unit) * unit;
  const high = Math.ceil(Math.max(...valid) / unit) * unit;
  return [low, high > low ? high : low + unit];
}

/** Tick steps in hours, in minutes and in degrees. */
export const HOUR_STEPS = [1, 2, 3, 4, 6, 12];
export const MINUTE_STEPS = [10, 15, 20, 30, 60, 120];
export const DEGREE_STEPS = [10, 20, 30, 60];

/** Ticks across a domain: the smallest of `steps` that leaves at most `max` of them. */
export function hourTicks([low, high]: [number, number], max = 7, steps = HOUR_STEPS): number[] {
  const step = steps.find((s) => Math.floor((high - low) / s) + 1 <= max) ?? steps[steps.length - 1];
  const first = Math.ceil(low / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= high; v += step) ticks.push(v);
  return ticks;
}

/** "HH:MM" of a number of minutes of the day. */
export function formatMinutes(minutes: number): string {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** True azimuth of the Sun at sunrise and sunset of every day, `null` where there is no event. */
export function eventAzimuths(
  trend: YearTrend,
  azimuthAt: (ms: number) => number,
): { sunrise: (number | null)[]; sunset: (number | null)[] } {
  return {
    sunrise: trend.days.map((d) => (d.sunriseMs === null ? null : azimuthAt(d.sunriseMs))),
    sunset: trend.days.map((d) => (d.sunsetMs === null ? null : azimuthAt(d.sunsetMs))),
  };
}

/** Degrees in the 360° window centred on `centre`, so that a series never jumps across north on the chart. */
export function aroundDegrees(degrees: number | null, centre: number): number | null {
  return degrees === null ? null : ((((degrees - centre + 180) % 360) + 360) % 360) - 180 + centre;
}

/**
 * SVG path of a series: it is interrupted where the value is `null` (no invented points) and, where `jumps[i]` is
 * set, steps vertically at the day instead of sloping, so that daylight saving changes stay visible.
 */
export function linePath(
  values: (number | null)[],
  jumps: boolean[],
  x: (index: number) => number,
  y: (value: number) => number,
): string {
  const parts: string[] = [];
  let open = false;
  values.forEach((value, i) => {
    if (value === null) {
      open = false;
      return;
    }
    const px = x(i).toFixed(1);
    const py = y(value).toFixed(1);
    if (!open) {
      parts.push(`M${px} ${py}`);
      open = true;
    } else if (jumps[i] && values[i - 1] !== null) {
      parts.push(`L${px} ${y(values[i - 1]).toFixed(1)}L${px} ${py}`);
    } else {
      parts.push(`L${px} ${py}`);
    }
  });
  return parts.join('');
}

/** A day of the year with the value that makes it an extreme; `ms` is the instant for sunrise and sunset. */
export interface Extreme {
  index: number;
  value: number;
  ms: number | null;
}

/** Run of consecutive days of a year (indices, inclusive). */
export interface DayPeriod {
  start: number;
  end: number;
}

/** An extreme length in hours and the periods of days that reach it (several days at the polar plateaus). */
export interface DurationExtreme {
  value: number;
  periods: DayPeriod[];
}

/** Extremes of a year; `null` when no day has the datum. Ties in sunrise, sunset and noon go to the first day. */
export interface YearExtremes {
  longest: DurationExtreme | null;
  shortest: DurationExtreme | null;
  longestNight: DurationExtreme | null;
  shortestNight: DurationExtreme | null;
  earliestSunrise: Extreme | null;
  latestSunrise: Extreme | null;
  earliestSunset: Extreme | null;
  latestSunset: Extreme | null;
  highestSun: Extreme | null;
  lowestSun: Extreme | null;
}

type Datum = { value: number; ms: number | null } | null;

/**
 * Two lengths are the same extreme within this many hours (0.01 s, about the resolution of the stored values). A
 * wider margin would join the three days around the solstice of a mid latitude, which differ by under a second.
 */
const SAME_LENGTH = 0.01 / 3600;

/** First day with the smallest (`sign` -1) or largest (`sign` 1) value; days without the datum are skipped. */
function extremeOf(days: TrendDay[], sign: 1 | -1, get: (day: TrendDay) => Datum) {
  let best: Extreme | null = null;
  days.forEach((day, index) => {
    const datum = get(day);
    if (datum && (best === null || (datum.value - best.value) * sign > 0)) best = { index, ...datum };
  });
  return best;
}

/** Smallest (`sign` -1) or largest (`sign` 1) length of the days and the runs of days that have it. */
function durationExtreme(days: TrendDay[], sign: 1 | -1, get: (day: TrendDay) => number): DurationExtreme | null {
  if (days.length === 0) return null;
  const values = days.map(get);
  const value = sign > 0 ? Math.max(...values) : Math.min(...values);
  const periods: DayPeriod[] = [];
  values.forEach((v, i) => {
    if (Math.abs(v - value) > SAME_LENGTH) return;
    const last = periods[periods.length - 1];
    if (last && last.end === i - 1) last.end = i;
    else periods.push({ start: i, end: i });
  });
  return { value, periods };
}

/**
 * Longest and shortest day and night, earliest and latest sunrise and sunset (wall-clock hours, as in the charts)
 * and the highest and lowest Sun at solar noon. `noonElevation` gives the elevation of the Sun at an instant.
 * Days without sunrise and sunset count exactly 24 h of day (midnight sun) or of night (polar night), whatever the
 * solar day lasts (it varies by some seconds), so that they form one plateau of equal days.
 */
export function yearExtremes(trend: YearTrend, noonElevation: (ms: number) => number): YearExtremes {
  const { days } = trend;
  const sunrise = (d: TrendDay): Datum => (d.sunrise === null ? null : { value: d.sunrise, ms: d.sunriseMs });
  const sunset = (d: TrendDay): Datum => (d.sunset === null ? null : { value: d.sunset, ms: d.sunsetMs });
  const noon = (d: TrendDay): Datum => ({ value: noonElevation(d.noonMs), ms: null });
  const eventless = (d: TrendDay) => d.sunrise === null && d.sunset === null;
  const length = (d: TrendDay) => (eventless(d) && d.midnightSun ? 24 : eventless(d) && d.polarNight ? 0 : d.length);
  const night = (d: TrendDay) => (eventless(d) && d.midnightSun ? 0 : eventless(d) && d.polarNight ? 24 : d.night);
  return {
    longest: durationExtreme(days, 1, length),
    shortest: durationExtreme(days, -1, length),
    longestNight: durationExtreme(days, 1, night),
    shortestNight: durationExtreme(days, -1, night),
    earliestSunrise: extremeOf(days, -1, sunrise),
    latestSunrise: extremeOf(days, 1, sunrise),
    earliestSunset: extremeOf(days, -1, sunset),
    latestSunset: extremeOf(days, 1, sunset),
    highestSun: extremeOf(days, 1, noon),
    lowestSun: extremeOf(days, -1, noon),
  };
}

/**
 * Days whose Sun is above (`night`: at the solar midnight) or below (`day`: at the solar noon) a twilight
 * threshold in degrees, with the number of days and the periods they form.
 */
export interface TwilightPeriods {
  kind: 'night' | 'day';
  elevation: number;
  days: number;
  periods: DayPeriod[];
}

/**
 * Bright nights (the Sun at solar midnight stays above −6°, −12° or −18°) and dark days (the Sun at solar noon
 * stays below them), nights first, each by threshold. Thresholds without any such day are left out. The Sun's
 * geometric elevation is used (`elevationAt` gives it at an instant), because the engine's twilight thresholds are
 * geometric. A period may occur at both ends of the year (summer or winter of the southern hemisphere).
 */
export function twilightPeriods(trend: YearTrend, elevationAt: (ms: number) => number): TwilightPeriods[] {
  const midnight = trend.days.map((day) => elevationAt(day.midnightMs));
  const noon = trend.days.map((day) => elevationAt(day.noonMs));
  const result: TwilightPeriods[] = [];
  for (const kind of ['night', 'day'] as const) {
    for (const elevation of [CIVIL_ELEVATION, NAUTICAL_ELEVATION, ASTRONOMICAL_ELEVATION]) {
      const periods: DayPeriod[] = [];
      let days = 0;
      (kind === 'night' ? midnight : noon).forEach((value, i) => {
        if (kind === 'night' ? value <= elevation : value >= elevation) return;
        days++;
        const last = periods[periods.length - 1];
        if (last && last.end === i - 1) last.end = i;
        else periods.push({ start: i, end: i });
      });
      if (days > 0) result.push({ kind, elevation, days, periods });
    }
  }
  return result;
}
