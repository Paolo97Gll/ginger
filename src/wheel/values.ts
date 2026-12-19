import type { NorthMode } from '../app/types';

/** Names of the 16 compass points from the translation (space separated, starting at north). */
export function compassLabel(azimuth: number, names: string): string {
  const points = names.split(' ');
  return points[Math.round((((azimuth % 360) + 360) % 360) / 22.5) % points.length];
}

/** Azimuth to show: true north, or magnetic north when the declination (east positive) is subtracted. */
export function displayAzimuth(trueAzimuth: number, north: NorthMode, declination = 0): number {
  const azimuth = north === 'magnetic' ? trueAzimuth - declination : trueAzimuth;
  return ((azimuth % 360) + 360) % 360;
}

/** Elevation with an explicit sign and one decimal: "+2.3", "−0.4", "0.0". */
export function formatElevation(elevation: number): string {
  const text = Math.abs(elevation).toFixed(1);
  if (text === '0.0') return text;
  return `${elevation < 0 ? '−' : '+'}${text}`;
}

/** Length of the shadow of an object relative to its height, or null when the Sun is not above the horizon. */
export function shadowRatio(elevation: number): number | null {
  return elevation > 0 ? 1 / Math.tan((elevation * Math.PI) / 180) : null;
}

/** Shadow ratio text with one decimal; long shadows are capped as ">99". */
export function formatShadow(ratio: number | null): string {
  if (ratio === null) return '—';
  return ratio > 99 ? '>99' : ratio.toFixed(ratio < 10 ? 2 : 1);
}

/** Countdown H:MM:SS from a duration in ms; derived from the instants, never incremented. */
export function formatCountdown(durationMs: number): string {
  const total = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

/** Local 24 h time "HH:MM" in a zone; `rounded` rounds to the nearest minute instead of truncating. */
export function formatClock(timeMs: number, timeZone: string, rounded = false): string {
  let formatter = clockFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    });
    clockFormatters.set(timeZone, formatter);
  }
  return formatter.format(rounded ? timeMs + 30_000 : timeMs);
}

/** Day offset suffix of an event: "+1 d", "−1 d" or an empty string. */
export function formatDayOffset(offset: number): string {
  if (offset === 0) return '';
  return `${offset > 0 ? '+' : '−'}${Math.abs(offset)} d`;
}

/** Duration in whole minutes as "8h 43m". */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

/** Duration of a phase: "46m" below an hour, "2h 05m" above. */
export function formatSpan(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : formatDuration(seconds);
}

/** Change of a duration with its sign: "+1m 52s", "−2m 05s", "+1h 10m" over an hour, "0m 00s" when none. */
export function formatChange(seconds: number): string {
  const total = Math.round(Math.abs(seconds));
  const sign = total === 0 ? '' : seconds < 0 ? '−' : '+';
  if (total >= 3600)
    return `${sign}${Math.floor(total / 3600)}h ${String(Math.floor((total % 3600) / 60)).padStart(2, '0')}m`;
  return `${sign}${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
}

/** Elevation threshold of a phase with its sign and the degree sign: "−18°", "+6°", "−0.8°". */
export function formatLimit(value: number): string {
  return Number.isInteger(value)
    ? `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}°`
    : `${formatElevation(value)}°`;
}

/**
 * Font size that makes a text fit a width: `units` is the text width in ems (monospace advance is 0.6 em per digit),
 * never above `max` nor below `min`.
 */
export function fitFontSize(units: number, width: number, max: number, min = 9): number {
  return Math.max(min, Math.min(max, width / Math.max(units, 0.1)));
}
