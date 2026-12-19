import { eventsFor } from '../app/today';
import type { Location } from '../app/types';
import {
  addDays,
  ASTRONOMICAL_ELEVATION,
  BLUE_LOWER_ELEVATION,
  CIVIL_ELEVATION,
  type CrossingEventType,
  type DailyEvents,
  type EventResult,
  GOLDEN_BLUE_ELEVATION,
  GOLDEN_UPPER_ELEVATION,
  HORIZON_ELEVATION,
  type LocalDate,
  NAUTICAL_ELEVATION,
  sunPosition,
} from '../engine';

/** A way of cutting the Sun's elevation into bands, each bounded by a crossing in the morning and one in the evening. */
interface Partition {
  /** Crossings met while the Sun climbs, from the lowest threshold to the highest. */
  rising: CrossingEventType[];
  /** The same thresholds met while the Sun goes down, in the same order. */
  falling: CrossingEventType[];
  /** Elevation of the thresholds, in degrees. */
  limits: number[];
  /** Name of each band, from the darkest (`limits.length + 1` of them). */
  bands: string[];
}

/** The light phases of the app: the golden hour is -4..+6 degrees, the blue hour -8..-4 (the engine's definitions). */
export const LIGHT: Partition = {
  rising: ['astronomicalDawn', 'nauticalDawn', 'blueHourMorningStart', 'blueHourMorningEnd', 'goldenHourMorningEnd'],
  falling: ['astronomicalDusk', 'nauticalDusk', 'blueHourEveningEnd', 'blueHourEveningStart', 'goldenHourEveningStart'],
  limits: [
    ASTRONOMICAL_ELEVATION,
    NAUTICAL_ELEVATION,
    BLUE_LOWER_ELEVATION,
    GOLDEN_BLUE_ELEVATION,
    GOLDEN_UPPER_ELEVATION,
  ],
  bands: ['night', 'astronomicalTwilight', 'nauticalTwilight', 'blueHour', 'goldenHour', 'day'],
};

/** The classic twilights, down from the sunrise/sunset horizon: civil to -6, nautical to -12, astronomical to -18. */
export const TWILIGHT: Partition = {
  rising: ['astronomicalDawn', 'nauticalDawn', 'civilDawn', 'sunrise'],
  falling: ['astronomicalDusk', 'nauticalDusk', 'civilDusk', 'sunset'],
  limits: [ASTRONOMICAL_ELEVATION, NAUTICAL_ELEVATION, CIVIL_ELEVATION, HORIZON_ELEVATION],
  bands: ['night', 'astronomical', 'nautical', 'civil', 'day'],
};

/** One stretch of the day spent in a band. */
export interface Segment {
  band: string;
  start: number;
  end: number;
  /** Before the solar noon, after it, or across it (a band the Sun never leaves around noon). */
  part: 'morning' | 'evening' | 'whole';
  /** The stretch goes on from the previous solar day (it starts at the solar midnight). */
  fromEdge: boolean;
  /** The stretch goes on into the next solar day. */
  toEdge: boolean;
}

/** A band with its total time and, when it does not occur, why. */
export interface BandInfo {
  band: string;
  /** Elevation limits in degrees, null when open. */
  lower: number | null;
  upper: number | null;
  seconds: number;
  /** For a band that does not occur: the Sun never gets below its upper limit or never above its lower limit. */
  missing?: { kind: 'below' | 'above'; value: number };
}

/** A partition applied to a day. */
export interface Timeline {
  bands: BandInfo[];
  /** Chronological. */
  segments: Segment[];
}

/** What the Sun does at the horizon on the solar day. */
export type SunDayKind = 'normal' | 'polarNight' | 'polarDay';

/** Everything the detail screen shows about one local date. */
export interface DayDetails {
  daily: DailyEvents;
  kind: SunDayKind;
  sunriseAzimuth: number | null;
  sunsetAzimuth: number | null;
  /** Seconds the Sun is below the horizon within the solar day. */
  nightSeconds: number;
  /** Day length minus the one of the previous day, in seconds. */
  dayChangeSeconds: number;
  light: Timeline;
  twilight: Timeline;
}

/** Instant of a crossing when it happens, else the given edge of the day (or null when the band is not reached). */
function crossing(result: EventResult, whenAbove: number | null, whenBelow: number | null): number | null {
  if (result.kind === 'time') return result.time;
  if (result.kind === 'always-above') return whenAbove;
  if (result.kind === 'always-below') return whenBelow;
  return null;
}

/**
 * Cuts the solar day into the bands of a partition. The Sun climbs through the bands in the morning and goes down
 * through them in the evening; a crossing that never happens says whether the band is out of reach or the Sun is
 * already (or still) in it at the edge of the day. Stretches that meet at the solar noon are joined.
 */
function timelineOf(daily: DailyEvents, partition: Partition): Timeline {
  const { rising, falling, limits } = partition;
  const midnight = daily.previousSolarMidnight;
  const next = daily.solarMidnight;
  const noon = daily.solarNoon;
  const n = limits.length;
  const events = (types: CrossingEventType[], i: number) => daily.events[types[i]];
  const stretches: Omit<Segment, 'fromEdge' | 'toEdge'>[] = [];
  const add = (band: number, start: number | null, end: number | null, part: 'morning' | 'evening') => {
    if (start !== null && end !== null && end > start)
      stretches.push({ band: partition.bands[band], start, end, part });
  };
  for (let k = 0; k <= n; k++) {
    add(
      k,
      k === 0 ? midnight : crossing(events(rising, k - 1), midnight, null),
      k === n ? noon : crossing(events(rising, k), null, noon),
      'morning',
    );
  }
  for (let k = n; k >= 0; k--) {
    add(
      k,
      k === n ? noon : crossing(events(falling, k), null, noon),
      k === 0 ? next : crossing(events(falling, k - 1), next, null),
      'evening',
    );
  }
  const segments: Segment[] = [];
  for (const stretch of stretches) {
    const last = segments[segments.length - 1];
    if (last && last.band === stretch.band && last.end === stretch.start) {
      last.end = stretch.end;
      last.part = 'whole';
    } else {
      segments.push({ ...stretch, fromEdge: false, toEdge: false });
    }
  }
  for (const segment of segments) {
    segment.fromEdge = segment.start === midnight;
    segment.toEdge = segment.end === next;
  }
  const lowest = Math.min(daily.noonElevation, daily.midnightElevation);
  const bands = partition.bands.map((band, k): BandInfo => {
    const lower = k === 0 ? null : limits[k - 1];
    const upper = k === n ? null : limits[k];
    const seconds = segments.filter((s) => s.band === band).reduce((sum, s) => sum + (s.end - s.start) / 1000, 0);
    let missing: BandInfo['missing'];
    if (seconds === 0) {
      missing =
        lower === null || (upper !== null && lowest >= upper)
          ? { kind: 'below', value: upper }
          : { kind: 'above', value: lower };
    }
    return { band, lower, upper, seconds, missing };
  });
  return { bands, segments };
}

/** Statistics and phases of a local date for a place, from the engine's daily events (and the previous day's). */
export function dayDetails(location: Location, date: LocalDate, elevationCorrection: boolean): DayDetails {
  const options = { elevationCorrection };
  const daily = eventsFor(location, date, options);
  const { events } = daily;
  let kind: SunDayKind = 'normal';
  if (events.sunrise.kind === 'always-below' && events.sunset.kind === 'always-below') kind = 'polarNight';
  else if (events.sunrise.kind === 'always-above' && events.sunset.kind === 'always-above') kind = 'polarDay';
  const azimuthAt = (result: EventResult) =>
    result.kind === 'time' ? sunPosition(result.time, location).azimuth : null;
  return {
    daily,
    kind,
    sunriseAzimuth: azimuthAt(events.sunrise),
    sunsetAzimuth: azimuthAt(events.sunset),
    nightSeconds: (daily.solarMidnight - daily.previousSolarMidnight) / 1000 - daily.dayLengthSeconds,
    dayChangeSeconds: daily.dayLengthSeconds - eventsFor(location, addDays(date, -1), options).dayLengthSeconds,
    light: timelineOf(daily, LIGHT),
    twilight: timelineOf(daily, TWILIGHT),
  };
}
