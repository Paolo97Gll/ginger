import { dayLength, definitionsFor, solveSolarDay } from './daily';
import { checkPlace } from './sun';
import type { EventOptions, EventResult, Place } from './types';
import { addDays, startOfLocalDate, toEpochDay } from './tz';

/** State codes of the `sunriseState` and `sunsetState` arrays. */
export const YEAR_STATE = { time: 0, alwaysAbove: 1, alwaysBelow: 2, none: 3 } as const;

/**
 * Sunrise, sunset and day length of every local day of a year, in compact typed arrays that can be transferred
 * from a Web Worker without copying. Index 0 is 1 January. Times are epoch milliseconds, `NaN` when the event does
 * not happen (see the state arrays and {@link YEAR_STATE}).
 */
export interface SolarYear {
  year: number;
  timeZone: string;
  days: number;
  sunrise: Float64Array;
  sunset: Float64Array;
  noon: Float64Array;
  /** Seconds of daylight within the solar day. */
  dayLength: Float32Array;
  /** Seconds of the solar day (from the previous solar midnight to the next one): the night is this minus `dayLength`. */
  solarDay: Float32Array;
  sunriseState: Uint8Array;
  sunsetState: Uint8Array;
}

/** Maps an event result to its state code and time. */
function store(result: EventResult, times: Float64Array, states: Uint8Array, i: number): void {
  switch (result.kind) {
    case 'time':
      times[i] = result.time;
      states[i] = YEAR_STATE.time;
      break;
    case 'always-above':
      times[i] = NaN;
      states[i] = YEAR_STATE.alwaysAbove;
      break;
    case 'always-below':
      times[i] = NaN;
      states[i] = YEAR_STATE.alwaysBelow;
      break;
    default:
      times[i] = NaN;
      states[i] = YEAR_STATE.none;
  }
}

/**
 * Sunrise, sunset, noon and day length for every day of a local year; about 0.1 ms per day. Pure, allocation-light
 * (a few small arrays per day), meant for the "Yearly Overview" tile in a Web Worker.
 */
export function solarYear(place: Place, year: number, timeZone: string, options: EventOptions = {}): SolarYear {
  const { latitude, longitude, elevation } = checkPlace(place);
  const first = { year, month: 1, day: 1 };
  const days = toEpochDay({ year: year + 1, month: 1, day: 1 }) - toEpochDay(first);
  const definitions = definitionsFor(elevation, options).filter((d) => d.type === 'sunrise' || d.type === 'sunset');
  const out: SolarYear = {
    year,
    timeZone,
    days,
    sunrise: new Float64Array(days),
    sunset: new Float64Array(days),
    noon: new Float64Array(days),
    dayLength: new Float32Array(days),
    solarDay: new Float32Array(days),
    sunriseState: new Uint8Array(days),
    sunsetState: new Uint8Array(days),
  };
  let start = startOfLocalDate(first, timeZone);
  for (let i = 0; i < days; i++) {
    const nextStart = startOfLocalDate(addDays(first, i + 1), timeZone);
    const solution = solveSolarDay(latitude, longitude, (start + nextStart) / 2, definitions, 12);
    const [sunrise, sunset] = solution.results;
    store(sunrise, out.sunrise, out.sunriseState, i);
    store(sunset, out.sunset, out.sunsetState, i);
    out.noon[i] = solution.noon;
    out.solarDay[i] = (solution.nextMidnight - solution.previousMidnight) / 1000;
    out.dayLength[i] = dayLength(sunrise, sunset, solution.previousMidnight, solution.nextMidnight);
    start = nextStart;
  }
  return out;
}
