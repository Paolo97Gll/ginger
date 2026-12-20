import { localDateOf } from '../engine';
import { formatDateLabel, formatTime } from '../format';
import type { Language } from '../i18n';

/**
 * Wall-clock range of two instants in a time zone: "15:36 \u2013 19:36", or with the date of each end and without
 * the year ("2 Jan 23:36 \u2013 3 Jan 03:36") when they fall on different local days.
 */
export function formatTimeRange(startMs: number, endMs: number, timeZone: string, language: Language): string {
  const start = localDateOf(startMs, timeZone);
  const end = localDateOf(endMs, timeZone);
  const sameDay = start.year === end.year && start.month === end.month && start.day === end.day;
  const at = (ms: number, date: typeof start) =>
    sameDay ? formatTime(ms, timeZone) : `${formatDateLabel(date, language, false, false)} ${formatTime(ms, timeZone)}`;
  return `${at(startMs, start)} \u2013 ${at(endMs, end)}`;
}
