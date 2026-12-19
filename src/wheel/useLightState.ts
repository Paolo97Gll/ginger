import { useRef } from 'preact/hooks';

import type { Location } from '../app/types';
import { type LightState, lightState } from '../engine';

/** Longest time a state without a next transition (polar day, for example) is reused. */
const NO_TRANSITION_TTL_MS = 6 * 3_600_000;

interface Cached {
  key: string;
  computedAt: number;
  state: LightState;
}

/**
 * Light state (phase and next transition) at `now`. The engine search is not repeated every second: the result is
 * reused until `now` reaches the next transition, goes back before the computation or the place changes.
 */
export function useLightState(
  location: Location,
  elevationCorrection: boolean,
  now: number,
  enabled: boolean,
): LightState | null {
  const cache = useRef<Cached | undefined>(undefined);
  if (!enabled) return null;
  const key = [
    location.latitude,
    location.longitude,
    location.elevation ?? 0,
    location.timezone,
    elevationCorrection,
  ].join('|');
  const cached = cache.current;
  const next = cached?.state.next;
  const valid =
    cached &&
    cached.key === key &&
    now >= cached.computedAt &&
    (next ? now < next.time : now - cached.computedAt < NO_TRANSITION_TTL_MS);
  if (valid) return cached.state;
  const state = lightState(location, location.timezone, now, { elevationCorrection });
  cache.current = { key, computedAt: now, state };
  return state;
}
