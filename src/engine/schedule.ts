import type { DailyEventsCache } from './cache';
import { CROSSINGS, type DailyEvents, dailyEvents } from './daily';
import type { EventOptions, LocalDate, Place, SolarEventType } from './types';
import { addDays, localDateOf } from './tz';

/** Default search horizon: a bit more than a year, so even the polar events are found. */
export const DEFAULT_HORIZON_DAYS = 370;

/** Options of the forward searches. */
export interface ScheduleOptions extends EventOptions {
  /** How many items to return. Default 5 for events, 2 for magic light. */
  count?: number;
  /** Only these event types (default: all). */
  types?: readonly SolarEventType[];
  /** Search horizon in days (default 370). */
  horizonDays?: number;
  /** Optional memoization of the daily events. */
  cache?: DailyEventsCache;
}

/** An event instant. */
export interface ScheduledEvent {
  type: SolarEventType;
  /** Epoch milliseconds. */
  time: number;
}

/** Result of a forward search. */
export interface ScheduleResult<T> {
  events: T[];
  /** False when the horizon was reached before `count` items were found: `events` holds what exists. */
  complete: boolean;
}

/** Daily events through the cache when there is one. */
function dailyFor(place: Place, date: LocalDate, timeZone: string, options: ScheduleOptions): DailyEvents {
  return options.cache
    ? options.cache.get(place, date, timeZone, options)
    : dailyEvents(place, date, timeZone, options);
}

/** Events of one solar day as a flat list (the transits always exist, crossings only when they happen). */
function flatten(day: DailyEvents): ScheduledEvent[] {
  const list: ScheduledEvent[] = [
    { type: 'solarNoon', time: day.solarNoon },
    { type: 'solarMidnight', time: day.solarMidnight },
  ];
  for (const { type } of CROSSINGS) {
    const result = day.events[type];
    if (result.kind === 'time') list.push({ type, time: result.time });
  }
  return list;
}

/**
 * Calls `visit` with the daily events of consecutive dates, starting from the day before the local date of `nowMs`
 * (the late events of that solar day can still be upcoming), until `visit` returns true or the horizon is reached.
 */
export function walkDays(
  place: Place,
  timeZone: string,
  nowMs: number,
  options: ScheduleOptions,
  visit: (day: DailyEvents) => boolean,
): boolean {
  const first = addDays(localDateOf(nowMs, timeZone), -1);
  const horizon = options.horizonDays ?? DEFAULT_HORIZON_DAYS;
  for (let i = 0; i <= horizon + 1; i++) {
    if (visit(dailyFor(place, addDays(first, i), timeZone, options))) return true;
  }
  return false;
}

/**
 * The next `count` events strictly after `nowMs`, across day boundaries, in chronological order. Looks day by day
 * up to the horizon, so in the polar regions an event that is weeks away is still found; the result says when
 * fewer than `count` events exist within the horizon.
 */
export function nextEvents(
  place: Place,
  timeZone: string,
  nowMs: number,
  options: ScheduleOptions = {},
): ScheduleResult<ScheduledEvent> {
  const count = options.count ?? 5;
  const wanted = options.types ? new Set<SolarEventType>(options.types) : null;
  const found: ScheduledEvent[] = [];
  // Solar days tile the time axis, so once a whole day has been collected later days only hold later events.
  const complete = walkDays(place, timeZone, nowMs, options, (day) => {
    for (const event of flatten(day)) {
      if (event.time > nowMs && (!wanted || wanted.has(event.type))) found.push(event);
    }
    return found.length >= count;
  });
  found.sort((a, b) => a.time - b.time);
  return { events: found.slice(0, count), complete };
}

/** A golden hour or blue hour window. */
export interface MagicLightWindow {
  kind: 'golden' | 'blue';
  period: 'morning' | 'evening';
  /** Epoch milliseconds. */
  start: number;
  end: number;
  /** True when the window contains `nowMs`. */
  active: boolean;
}

/**
 * Magic-light windows of one solar day: the maximal intervals where the Sun is inside the band, as in
 * `lightPhaseForElevation`. A crossing that does not happen says where the Sun is at the edge of the half day: the
 * Sun can already be inside the band at the solar midnight (window from the edge, for example a Sun that stays
 * between +3 and +40 degrees never crosses -4) or still inside it at the solar noon (it never gets above the
 * upper limit: morning and evening are one window). Windows that meet at a solar midnight stay two, one per solar day.
 */
function magicWindows(day: DailyEvents): Omit<MagicLightWindow, 'active'>[] {
  const { previousSolarMidnight: before, solarNoon: noon, solarMidnight: after } = day;
  /** Instant of a crossing, else the given edge for `always-above` / `always-below` (null: the band is out of reach). */
  const at = (type: keyof DailyEvents['events'], whenAbove: number | null, whenBelow: number | null) => {
    const result = day.events[type];
    if (result.kind === 'time') return result.time;
    if (result.kind === 'always-above') return whenAbove;
    return result.kind === 'always-below' ? whenBelow : null;
  };
  const windows: Omit<MagicLightWindow, 'active'>[] = [];
  const add = (
    kind: 'golden' | 'blue',
    morning: [number | null, number | null],
    evening: [number | null, number | null],
  ) => {
    const [morningStart, morningEnd] = morning;
    const [eveningStart, eveningEnd] = evening;
    const has = (start: number | null, end: number | null) => start !== null && end !== null && end > start;
    if (has(morningStart, morningEnd) && morningEnd === noon && eveningStart === noon && has(noon, eveningEnd)) {
      windows.push({ kind, period: 'morning', start: morningStart, end: eveningEnd });
      return;
    }
    if (has(morningStart, morningEnd)) windows.push({ kind, period: 'morning', start: morningStart, end: morningEnd });
    if (has(eveningStart, eveningEnd)) windows.push({ kind, period: 'evening', start: eveningStart, end: eveningEnd });
  };
  const blue: [[number | null, number | null], [number | null, number | null]] = [
    [at('blueHourMorningStart', before, null), at('blueHourMorningEnd', null, noon)],
    [at('blueHourEveningStart', null, noon), at('blueHourEveningEnd', after, null)],
  ];
  const golden: [[number | null, number | null], [number | null, number | null]] = [
    [at('blueHourMorningEnd', before, null), at('goldenHourMorningEnd', null, noon)],
    [at('goldenHourEveningStart', null, noon), at('blueHourEveningStart', after, null)],
  ];
  add('blue', ...blue);
  add('golden', ...golden);
  return windows.sort((x, y) => x.start - y.start);
}

/**
 * The next `count` (default 2) magic-light windows from `nowMs`: golden hour (Sun's centre from -4 to +6 degrees)
 * and blue hour (-8 to -4 degrees), morning and evening, in chronological order. A window in progress is included
 * with `active: true`. A window is a maximal interval, within a solar day, where the Sun is inside the band: it may
 * start or end at the +6 crossings without the Sun ever reaching -4 (high latitudes around the solstice), and it is
 * cut at the solar midnight (the next solar day continues it). Absent bands are skipped: no blue hour when the Sun
 * stays above -8 degrees (white nights) or below -4 (polar night), no golden hour when it stays above +6 (midnight
 * sun) or below -4.
 */
export function nextMagicLight(
  place: Place,
  timeZone: string,
  nowMs: number,
  options: ScheduleOptions = {},
): ScheduleResult<MagicLightWindow> {
  const count = options.count ?? 2;
  const found: MagicLightWindow[] = [];
  const complete = walkDays(place, timeZone, nowMs, options, (day) => {
    for (const w of magicWindows(day)) {
      if (w.end > nowMs) found.push({ ...w, active: w.start <= nowMs });
    }
    return found.length >= count;
  });
  found.sort((a, b) => a.start - b.start);
  return { events: found.slice(0, count), complete };
}
