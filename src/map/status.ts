import { MAX_COUNTDOWN_MS, searchCache, type SolarOptions } from '../app/today';
import type { Location } from '../app/types';
import { type LightPhase, lightPhaseForElevation, nextEvents, sunPosition } from '../engine';

/** Elevation above which the Sun counts as up (the standard sunrise threshold). */
const SUN_UP_ELEVATION = -0.833;

/** The next thing to happen to the Sun at a place: a sunrise or a sunset, or none within a day and a half. */
export type NextSun =
  { kind: 'sunrise' | 'sunset'; time: number } | { kind: 'polarNight' | 'midnightSun'; time?: undefined };

/** Light phase of a place at an instant and its next sunrise or sunset (what a marker and a list row show). */
export function placeStatus(
  place: Location,
  timeMs: number,
  options: SolarOptions,
): { phase: LightPhase; next: NextSun } {
  const { elevation } = sunPosition(timeMs, place);
  const found = nextEvents(place, place.timezone, timeMs, {
    ...options,
    count: 1,
    types: ['sunrise', 'sunset'],
    cache: searchCache,
  }).events[0];
  const next: NextSun =
    found && found.time - timeMs <= MAX_COUNTDOWN_MS
      ? { kind: found.type as 'sunrise' | 'sunset', time: found.time }
      : { kind: elevation >= SUN_UP_ELEVATION ? 'midnightSun' : 'polarNight' };
  return { phase: lightPhaseForElevation(elevation), next };
}

/** Token colouring a light phase on markers and rows. */
export const PHASE_COLOR: Record<LightPhase, string> = {
  day: 'var(--p5)',
  goldenHour: 'var(--gold)',
  blueHour: 'var(--p3)',
  nauticalTwilight: 'var(--p3)',
  astronomicalTwilight: 'var(--p2)',
  night: 'var(--p2)',
};

/** CSS gradient of the light through a local day of a place, sampled every quarter of an hour. */
export function lightGradient(place: Location, start: number, end: number): string {
  const samples = 96;
  const stops = Array.from({ length: samples + 1 }, (_, i) => {
    const { elevation } = sunPosition(start + ((end - start) * i) / samples, place);
    return `${TRACK_COLOR[lightPhaseForElevation(elevation)]} ${((100 * i) / samples).toFixed(1)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

const TRACK_COLOR: Record<LightPhase, string> = {
  day: 'var(--p5)',
  goldenHour: 'var(--p4)',
  blueHour: 'var(--p3)',
  nauticalTwilight: 'var(--p2)',
  astronomicalTwilight: 'var(--p1)',
  night: 'var(--p1)',
};
