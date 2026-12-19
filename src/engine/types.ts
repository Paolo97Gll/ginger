/** Geographic place. Latitude and longitude in degrees (WGS84), elevation in metres above sea level. */
export interface Place {
  latitude: number;
  longitude: number;
  /** Observer elevation in metres; `undefined` is treated as 0. Only used for the horizon dip of sunrise/sunset. */
  elevation?: number;
}

/** Calendar date in a local time zone. `month` is 1-12. */
export interface LocalDate {
  year: number;
  month: number;
  day: number;
}

/** Options shared by the daily-event computations. */
export interface EventOptions {
  /**
   * Lower the sunrise/sunset threshold by the horizon dip of the observer elevation
   * (0.0293 degrees times the square root of the elevation in metres). Default true.
   */
  elevationCorrection?: boolean;
}

/**
 * Outcome of looking for one solar event on one solar day.
 *
 * - `time`: the event happens at `time` (epoch milliseconds).
 * - `always-above`: the Sun stays above the event threshold for the whole search window (polar day for the
 *   sunset, white night for the astronomical dusk, ...).
 * - `always-below`: the Sun stays below the threshold (polar night for the sunrise, ...).
 * - `none`: the Sun crosses the threshold in the opposite direction only; this happens only within a fraction of a
 *   degree from the poles, where crossings are ill-conditioned.
 */
export type EventResult =
  { kind: 'time'; time: number } | { kind: 'always-above' } | { kind: 'always-below' } | { kind: 'none' };

/** Events where the elevation of the Sun's centre crosses a threshold. */
export type CrossingEventType =
  | 'astronomicalDawn'
  | 'nauticalDawn'
  | 'blueHourMorningStart'
  | 'civilDawn'
  | 'blueHourMorningEnd'
  | 'sunrise'
  | 'goldenHourMorningEnd'
  | 'goldenHourEveningStart'
  | 'sunset'
  | 'blueHourEveningStart'
  | 'civilDusk'
  | 'blueHourEveningEnd'
  | 'nauticalDusk'
  | 'astronomicalDusk';

/** Every solar event: the crossings plus the two transits. */
export type SolarEventType = CrossingEventType | 'solarNoon' | 'solarMidnight';

/** Natural-light phases, ordered from darkest to brightest. */
export type LightPhase = 'night' | 'astronomicalTwilight' | 'nauticalTwilight' | 'blueHour' | 'goldenHour' | 'day';
