import { formatCountdown, formatTime } from '../../format';
import type { Language } from '../../i18n';

/** Long name of a time zone at an instant ("Central European Summer Time"), the id when the runtime has none. */
export function timeZoneName(timeMs: number, timeZone: string, language: Language): string {
  const parts = new Intl.DateTimeFormat(language, { timeZone, timeZoneName: 'long' }).formatToParts(timeMs);
  return parts.find((part) => part.type === 'timeZoneName')?.value ?? timeZone;
}

/** The device time zone, shown only when its clock reads differently from the place's at that instant. */
export function differentDeviceZone(timeMs: number, placeZone: string): string | null {
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!device || formatTime(timeMs, device) === formatTime(timeMs, placeZone)) return null;
  return device;
}

/** Fills "{t}" of a "in {t}" / "{t} ago" template with the distance in "H:MM:SS". */
export function formatDistance(template: string, distanceMs: number): string {
  return template.replace('{t}', formatCountdown(Math.abs(distanceMs)));
}
