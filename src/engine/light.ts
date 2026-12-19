import {
  ASTRONOMICAL_ELEVATION,
  BLUE_LOWER_ELEVATION,
  GOLDEN_BLUE_ELEVATION,
  GOLDEN_UPPER_ELEVATION,
  NAUTICAL_ELEVATION,
} from './daily';
import { nextEvents, type ScheduleOptions } from './schedule';
import { sunPosition } from './sun';
import type { CrossingEventType, LightPhase, Place } from './types';

/**
 * Light phase for a geometric elevation of the Sun's centre, in degrees (lower bounds are inclusive):
 * day from +6, golden hour from -4, blue hour from -8, nautical twilight from -12, astronomical twilight from -18,
 * night below.
 */
export function lightPhaseForElevation(elevation: number): LightPhase {
  if (elevation >= GOLDEN_UPPER_ELEVATION) return 'day';
  if (elevation >= GOLDEN_BLUE_ELEVATION) return 'goldenHour';
  if (elevation >= BLUE_LOWER_ELEVATION) return 'blueHour';
  if (elevation >= NAUTICAL_ELEVATION) return 'nauticalTwilight';
  if (elevation >= ASTRONOMICAL_ELEVATION) return 'astronomicalTwilight';
  return 'night';
}

/**
 * Events that change the light phase, with the phase before and after them. Sunrise, sunset and the civil twilight
 * crossings (-6 degrees, inside the blue hour) are not phase changes.
 */
const TRANSITIONS: Partial<Record<CrossingEventType, [LightPhase, LightPhase]>> = {
  astronomicalDawn: ['night', 'astronomicalTwilight'],
  nauticalDawn: ['astronomicalTwilight', 'nauticalTwilight'],
  blueHourMorningStart: ['nauticalTwilight', 'blueHour'],
  blueHourMorningEnd: ['blueHour', 'goldenHour'],
  goldenHourMorningEnd: ['goldenHour', 'day'],
  goldenHourEveningStart: ['day', 'goldenHour'],
  blueHourEveningStart: ['goldenHour', 'blueHour'],
  blueHourEveningEnd: ['blueHour', 'nauticalTwilight'],
  nauticalDusk: ['nauticalTwilight', 'astronomicalTwilight'],
  astronomicalDusk: ['astronomicalTwilight', 'night'],
};

/** A change of light phase at a precise instant. */
export interface LightTransition {
  event: CrossingEventType;
  /** Epoch milliseconds. */
  time: number;
  from: LightPhase;
  to: LightPhase;
}

/** Light phase at an instant and the next change of phase. */
export interface LightState {
  phase: LightPhase;
  /** Geometric elevation of the Sun's centre, in degrees. */
  elevation: number;
  /** Next phase change, or `null` when none happens within the search horizon (for example polar day). */
  next: LightTransition | null;
}

/**
 * Light phase at an instant, with the next transition of the phase. For a "light left until civil dusk" countdown
 * use `nextEvents(..., { types: ['civilDusk'] })`: civil dusk (-6 degrees) is no longer a phase change.
 */
export function lightState(place: Place, timeZone: string, nowMs: number, options: ScheduleOptions = {}): LightState {
  const elevation = sunPosition(nowMs, place).elevation;
  const types = Object.keys(TRANSITIONS) as CrossingEventType[];
  const { events } = nextEvents(place, timeZone, nowMs, { ...options, types, count: 1 });
  const found = events[0];
  const pair = found && TRANSITIONS[found.type as CrossingEventType];
  return {
    phase: lightPhaseForElevation(elevation),
    elevation,
    next: found ? { event: found.type as CrossingEventType, time: found.time, from: pair[0], to: pair[1] } : null,
  };
}
