import type { LocalDate } from './types';

/*
 * Time zone helpers built on Intl.DateTimeFormat (bundled with the runtime, so offline). Constructing a formatter
 * is slow, hence the per-zone cache. Local-date arithmetic is calendar arithmetic, never "+ 86400000".
 */

const MS_PER_DAY = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** Cached formatter for a zone; throws a RangeError for an unknown zone. */
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Epoch milliseconds of a UTC calendar date and time (years 100 and later). */
function utcMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

/** Local calendar fields of an instant in a zone. */
function localFields(timeMs: number, timeZone: string): number[] {
  const fields = [0, 0, 0, 0, 0, 0];
  for (const part of formatterFor(timeZone).formatToParts(timeMs)) {
    switch (part.type) {
      case 'year':
        fields[0] = Number(part.value);
        break;
      case 'month':
        fields[1] = Number(part.value);
        break;
      case 'day':
        fields[2] = Number(part.value);
        break;
      case 'hour':
        fields[3] = Number(part.value);
        break;
      case 'minute':
        fields[4] = Number(part.value);
        break;
      case 'second':
        fields[5] = Number(part.value);
        break;
    }
  }
  return fields;
}

/** UTC offset of a zone at an instant, in milliseconds (positive east of Greenwich). */
export function utcOffsetMs(timeMs: number, timeZone: string): number {
  const [year, month, day, hour, minute, second] = localFields(timeMs, timeZone);
  const whole = Math.floor(timeMs / 1000) * 1000;
  return utcMs(year, month, day, hour, minute, second) - whole;
}

/** Local calendar date of an instant in a zone. */
export function localDateOf(timeMs: number, timeZone: string): LocalDate {
  const [year, month, day] = localFields(timeMs, timeZone);
  return { year, month, day };
}

/**
 * Instant of a local date and time. Ambiguous times (clocks set back) resolve to the first occurrence; times that
 * do not exist (clocks set forward, skipped days) are shifted forward by the length of the gap, like the
 * "compatible" disambiguation of Temporal.
 */
export function localToInstant(
  date: LocalDate,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const local = utcMs(date.year, date.month, date.day, hour, minute, second);
  const before = utcOffsetMs(local - MS_PER_DAY, timeZone);
  const after = utcOffsetMs(local + MS_PER_DAY, timeZone);
  let best = Number.POSITIVE_INFINITY;
  for (const offset of before === after ? [before] : [before, after]) {
    const candidate = local - offset;
    if (utcOffsetMs(candidate, timeZone) === offset) best = Math.min(best, candidate);
  }
  return Number.isFinite(best) ? best : local - before;
}

/** First instant of a local date (for a skipped date, the instant of the clock change). */
export function startOfLocalDate(date: LocalDate, timeZone: string): number {
  return localToInstant(date, 0, 0, 0, timeZone);
}

/** First instant after a local date, that is the start of the next one. The length is 23, 24 or 25 h on DST days. */
export function endOfLocalDate(date: LocalDate, timeZone: string): number {
  return startOfLocalDate(addDays(date, 1), timeZone);
}

/** Days since 1970-01-01 of a calendar date (proleptic Gregorian). */
export function toEpochDay(date: LocalDate): number {
  return Math.round(utcMs(date.year, date.month, date.day) / MS_PER_DAY);
}

/** Calendar date of a number of days since 1970-01-01. */
export function fromEpochDay(epochDay: number): LocalDate {
  const d = new Date(epochDay * MS_PER_DAY);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Adds (or subtracts) days to a calendar date. */
export function addDays(date: LocalDate, days: number): LocalDate {
  return fromEpochDay(toEpochDay(date) + days);
}

/** Number of calendar days from `from` to `to`. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

/** True if the zone identifier is known to the runtime. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/**
 * Day offset of an instant relative to a local date in a zone: -1 on the previous calendar day, 0 on the same
 * day, +1 on the next one (or more in absolute value if further away). The UI shows "+1 d" for events after
 * local midnight.
 */
export function dayOffset(timeMs: number, date: LocalDate, timeZone: string): number {
  return daysBetween(date, localDateOf(timeMs, timeZone));
}
