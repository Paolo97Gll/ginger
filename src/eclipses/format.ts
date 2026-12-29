import type { VisibleMaximum } from '../eclipse';
import type { LocalDate } from '../engine';
import type { Translate } from '../format';
import type { Language } from '../i18n';

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/** Width of the weekday and month names in a date. */
export interface DateNames {
  weekday: 'short' | 'long';
  month: 'short' | 'long';
}

const SHORT_DATE: DateNames = { weekday: 'short', month: 'short' };

/**
 * "Mon 2 Aug 2027" / "lun 2 ago 2027" for a calendar date; with long names "Monday 2 August 2027" /
 * "Lunedì 2 agosto 2027" (first letter capitalised).
 */
export function formatEclipseDate(date: LocalDate, language: Language, names: DateNames = SHORT_DATE): string {
  const key = `${language}|${names.weekday}|${names.month}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language === 'it' ? 'it-IT' : 'en-GB', {
      timeZone: 'UTC',
      weekday: names.weekday,
      day: 'numeric',
      month: names.month,
      year: 'numeric',
    });
    dateFormatters.set(key, formatter);
  }
  const text = formatter.format(Date.UTC(date.year, date.month - 1, date.day)).replace(',', '');
  return names.weekday === 'long' ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Exact duration of a phase: "2 h 12 min 05 s", "4 min 51 s", "37 s". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = String(seconds % 60).padStart(2, '0');
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min ${s} s`;
  if (m > 0) return `${m} min ${s} s`;
  return `${seconds} s`;
}

/** Coarse span for countdowns, two units at most: "3 d 4 h", "2 h 13 min", "12 min 05 s", "9 s". */
export function formatSpan(totalSeconds: number, t: Translate): string {
  const seconds = Math.floor(Math.abs(totalSeconds));
  const d = Math.floor(seconds / 86400);
  const h = Math.floor(seconds / 3600) % 24;
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  if (d > 0) return `${d} ${t('unit.day')} ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`;
  return `${s} s`;
}

/** From this many days on a distance is told in whole years ("in 55 years") instead of days. */
const YEARS_FROM_DAYS = 731;
const DAYS_PER_YEAR = 365.25;

/** Whole years of a distance in days when it is far enough to be told in years, else null. */
export function farYears(days: number): number | null {
  return Math.abs(days) >= YEARS_FROM_DAYS ? Math.floor(Math.abs(days) / DAYS_PER_YEAR) : null;
}

/** Distance of an instant from now: "in 2 h 13 min" for the future, "5 min 03 s ago" for the past, "now" within a second. Far instants: "in 55 years". */
export function formatContactDelta(deltaMs: number, t: Translate): string {
  if (Math.abs(deltaMs) < 1000) return t('eclipse.now');
  const years = farYears(deltaMs / 86400000);
  if (years !== null) return t(deltaMs > 0 ? 'eclipse.inYears' : 'eclipse.yearsAgo').replace('{n}', String(years));
  return t(deltaMs > 0 ? 'eclipse.in' : 'eclipse.ago').replace('{time}', formatSpan(deltaMs / 1000, t));
}

/** Magnitude with three decimals ("0.873"), with the decimal separator of the language. */
export function formatMagnitude(magnitude: number, language: Language): string {
  return new Intl.NumberFormat(language, { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(magnitude);
}

/** Obscuration as a percentage with one decimal ("82.1%"). */
export function formatObscuration(obscuration: number, language: Language): string {
  return new Intl.NumberFormat(language, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(obscuration);
}

/** Obscuration seen from a place, saying when it is the one at sunset or sunrise ("37.0% at sunset"). */
export function formatSeenObscuration(seen: VisibleMaximum, language: Language, t: Translate): string {
  const value = formatObscuration(seen.obscuration, language);
  if (!seen.at) return value;
  return t(seen.at === 'sunset' ? 'eclipse.atSunset' : 'eclipse.atSunrise').replace('{value}', value);
}
