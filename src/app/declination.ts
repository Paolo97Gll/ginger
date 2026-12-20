import { useEffect, useState } from 'preact/hooks';

import type { Location, NorthMode } from './types';

/** Magnetic north as the screens can apply it. */
export interface MagneticNorth {
  /** Declination in degrees (east positive); undefined while loading, with true north, or on fallback. */
  degrees?: number;
  /**
   * True when the north is magnetic but the World Magnetic Model can't be trusted at the place and instant (date
   * outside its validity, blackout zone, poles): the screens then use true north and say so.
   */
  fallback: boolean;
}

const TRUE_NORTH: MagneticNorth = { fallback: false };

/**
 * Magnetic declination at the place and instant when the north setting is magnetic. The model is imported lazily and
 * the value is refreshed once a day at most.
 */
export function useMagneticDeclination(location: Location, north: NorthMode, now: number): MagneticNorth {
  const [value, setValue] = useState<MagneticNorth & { key: string }>();
  const day = Math.floor(now / 86_400_000);
  const key = `${location.latitude.toFixed(2)},${location.longitude.toFixed(2)},${day}`;
  useEffect(() => {
    if (north !== 'magnetic') return;
    let cancelled = false;
    import('../data/wmm/wmm').then(({ magneticDeclination }) => {
      if (cancelled) return;
      const result = magneticDeclination(location.latitude, location.longitude, day * 86_400_000, location.elevation);
      const fallback = result.outOfRange || !result.reliable;
      setValue({ key, fallback, degrees: fallback ? undefined : result.degrees });
    });
    return () => {
      cancelled = true;
    };
  }, [north, key]);
  // A stale value (previous day or nearby place) is better than flipping back to true north while reloading.
  return north === 'magnetic' && value ? value : TRUE_NORTH;
}
