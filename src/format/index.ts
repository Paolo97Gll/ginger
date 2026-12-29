import { dayOffset, type LocalDate } from '../engine';
import type { Language } from '../i18n';
import type { TranslationKey } from '../i18n/en';

/** Translation function as returned by `useT()`. */
export type Translate = (key: TranslationKey) => string;

const MINUS = '\u2212';
const NO_VALUE = '\u2014';

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

/** Cached `Intl.DateTimeFormat`: constructing one is slow. */
function timeFormatter(timeZone: string, seconds: boolean): Intl.DateTimeFormat {
  const key = `${timeZone}|${seconds}`;
  let formatter = timeFormatters.get(key);
  if (!formatter) {
    // en-GB with hourCycle h23 always gives two-digit 24 h clock fields ("00:05", never "24:05").
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
      second: seconds ? '2-digit' : undefined,
    });
    timeFormatters.set(key, formatter);
  }
  return formatter;
}

/** Wall-clock time "HH:MM" (or "HH:MM:SS") of an instant in a time zone, 24 h. */
export function formatTime(timeMs: number, timeZone: string, seconds = false): string {
  return timeFormatter(timeZone, seconds).format(timeMs);
}

/** Time of day "HH:MM:SS" from seconds since midnight (apparent solar time). */
export function formatClock(secondsOfDay: number): string {
  const total = Math.floor(secondsOfDay) % 86400;
  return formatHms(total);
}

/** "H:MM:SS" countdown to a target; never negative. */
export function formatCountdown(remainingMs: number): string {
  return formatHms(Math.max(0, Math.ceil(remainingMs / 1000)), false);
}

function formatHms(totalSeconds: number, padHours = true): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor(totalSeconds / 60) % 60;
  const s = totalSeconds % 60;
  const hours = padHours ? String(h).padStart(2, '0') : String(h);
  return `${hours}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Day suffix of an instant relative to the shown date: "+1 d", "−1 d", or an empty string on the same day. */
export function formatDayOffset(timeMs: number, date: LocalDate, timeZone: string, t: Translate): string {
  const offset = dayOffset(timeMs, date, timeZone);
  if (offset === 0) return '';
  return `${offset > 0 ? '+' : MINUS}${Math.abs(offset)} ${t('unit.day')}`;
}

/** Short relative time such as "in 43 min" or "in 2 h 5 min" (rounded down to the minute, at least one minute). */
export function formatRelative(remainingMs: number, t: Translate): string {
  const minutes = Math.max(1, Math.floor(remainingMs / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t('relative.minutes').replace('{m}', String(m));
  if (m === 0) return t('relative.hours').replace('{h}', String(h));
  return t('relative.hoursMinutes').replace('{h}', String(h)).replace('{m}', String(m));
}

/** Signed degrees with one decimal and a real minus sign: "+2.3°", "−66.6°". */
export function formatSignedDegrees(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return `${(0).toFixed(digits)}°`;
  return `${rounded > 0 ? '+' : MINUS}${Math.abs(rounded).toFixed(digits)}°`;
}

/** Azimuth as a whole number of degrees in [0, 359]: "233°". */
export function formatAzimuth(degrees: number): string {
  return `${Math.round(((degrees % 360) + 360) % 360) % 360}°`;
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** 16-point compass label of an azimuth: English N/E/S/W, Italian N/E/S/O (West is "Ovest"). */
export function compassLabel(degrees: number, language: Language): string {
  const label = COMPASS[Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16];
  return language === 'it' ? label.replace(/W/g, 'O') : label;
}

/** Azimuth shifted from true to magnetic north (declination is positive east). */
export function azimuthFor(trueAzimuth: number, declination: number | undefined): number {
  return (((trueAzimuth - (declination ?? 0)) % 360) + 360) % 360;
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * "Fri 18 Dec" / "ven 18 dic" for a calendar date (the weekday does not depend on any time zone), with the year
 * ("Sat 18 Dec 2027") when asked. Without the weekday it is "18 Dec 2027".
 */
export function formatDateLabel(date: LocalDate, language: Language, withYear = false, withWeekday = true): string {
  const key = `${language}-${withYear}-${withWeekday}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language === 'it' ? 'it-IT' : 'en-GB', {
      timeZone: 'UTC',
      weekday: withWeekday ? 'short' : undefined,
      day: 'numeric',
      month: 'short',
      year: withYear ? 'numeric' : undefined,
    });
    dateFormatters.set(key, formatter);
  }
  return formatter.format(Date.UTC(date.year, date.month - 1, date.day)).replace(',', '');
}

/** Placeholder for a value that does not exist. */
export const EM_DASH = NO_VALUE;

/** A place as the labels need it: the nearest-city estimate (`name`) is what a GPS place is called after. */
export interface NamedPlace {
  name: string;
  nameIt?: string;
  latitude?: number;
  longitude?: number;
  source: 'gps' | 'city' | 'custom';
}

/**
 * Main label of a place: a city name as is, "Current location" for a GPS place (its estimate is a detail), "Near
 * <city>" or the coordinates for an unnamed point.
 */
export function formatPlaceTitle(place: NamedPlace, language: Language, t: Translate): string {
  if (place.source === 'gps') return t('location.current');
  if (place.source === 'custom') return formatNear(place, language, t);
  return language === 'it' && place.nameIt ? place.nameIt : place.name;
}

/**
 * Secondary label of a GPS place: "Near <city>", or the rounded coordinates when no city is close. Null for a city
 * place, which needs none.
 */
export function formatPlaceDetail(place: NamedPlace, language: Language, t: Translate): string | null {
  return place.source === 'gps' ? formatNear(place, language, t) : null;
}

/** "Near <city>", or the rounded coordinates when the place has no city name. */
function formatNear(place: NamedPlace, language: Language, t: Translate): string {
  const name = language === 'it' && place.nameIt ? place.nameIt : place.name;
  if (name) return t('location.near').replace('{city}', name);
  return formatCoordinates(place, language);
}

/** GPS accuracy label such as "Accuracy ±15 m" (whole metres, kilometres with one decimal from 1000 m). */
export function formatAccuracy(metres: number, language: Language, t: Translate): string {
  const value =
    metres >= 1000
      ? `${new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(metres / 1000)} km`
      : `${Math.round(metres)} m`;
  return t('location.accuracy').replace('{value}', value);
}

/** Size in decimal units, such as "45.3 MB"; a dash when unknown. */
export function formatBytes(bytes: number | undefined, language: Language): string {
  if (bytes === undefined) return EM_DASH;
  const [unit, size] = bytes >= 1e9 ? ['gigabyte', 1e9] : bytes >= 1e6 ? ['megabyte', 1e6] : ['kilobyte', 1e3];
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit: unit as string,
    maximumFractionDigits: 1,
  }).format(bytes / (size as number));
}

/** Rounded coordinates such as "45.70° N, 8.89° W". */
export function formatCoordinates(place: NamedPlace, language: Language): string {
  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const west = language === 'it' ? 'O' : 'W';
  const lat = place.latitude ?? 0;
  const lon = place.longitude ?? 0;
  return `${number.format(Math.abs(lat))}° ${lat >= 0 ? 'N' : 'S'}, ${number.format(Math.abs(lon))}° ${lon >= 0 ? 'E' : west}`;
}

/**
 * One-line place of the Today header: the city name, or "Current location, near <city>" (or its coordinates) for GPS;
 * "Last position" instead when the GPS is not delivering (`last`).
 */
export function formatPlaceLine(place: NamedPlace, language: Language, t: Translate, last = false): string {
  if (place.source !== 'gps') return formatPlaceTitle(place, language, t);
  const name = language === 'it' && place.nameIt ? place.nameIt : place.name;
  if (name) return t(last ? 'location.lastNear' : 'location.currentNear').replace('{city}', name);
  return t(last ? 'location.lastCoords' : 'location.currentCoords').replace(
    '{coords}',
    formatCoordinates(place, language),
  );
}
