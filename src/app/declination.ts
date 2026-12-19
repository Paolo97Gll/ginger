import { useEffect, useState } from 'preact/hooks';

import type { Location, NorthMode } from './types';

/**
 * Magnetic declination (degrees, east positive) at the place and instant, or undefined while loading or when the
 * north is true. The World Magnetic Model is imported lazily and the value is refreshed once a day at most.
 */
export function useMagneticDeclination(location: Location, north: NorthMode, now: number): number | undefined {
  const [value, setValue] = useState<{ key: string; degrees: number }>();
  const day = Math.floor(now / 86_400_000);
  const key = `${location.latitude.toFixed(2)},${location.longitude.toFixed(2)},${day}`;
  useEffect(() => {
    if (north !== 'magnetic') return;
    let cancelled = false;
    import('../data/wmm/wmm').then(({ magneticDeclination }) => {
      if (cancelled) return;
      const result = magneticDeclination(location.latitude, location.longitude, day * 86_400_000, location.elevation);
      setValue({ key, degrees: result.degrees });
    });
    return () => {
      cancelled = true;
    };
  }, [north, key]);
  // A stale value (previous day or nearby place) is better than flipping back to true north while reloading.
  return north === 'magnetic' ? value?.degrees : undefined;
}
