import { sunDistanceAt } from './sun';

/** One apsis of the Earth's orbit: epoch milliseconds (UT) and Earth-Sun distance in AU. */
export interface Apsis {
  time: number;
  distanceAu: number;
}

/** Perihelion and aphelion of a calendar year. */
export interface Apsides {
  perihelion: Apsis;
  aphelion: Apsis;
}

const MS_PER_DAY = 86_400_000;
/** Half-width of the interval the apsis instant is given in: the instant is that uncertain (see {@link apsides}). */
export const APSIS_UNCERTAINTY_MS = 2 * 3_600_000;
/** Half-width of the search window around the usual date (perihelion 2-5 January, aphelion 3-7 July). */
const WINDOW_MS = 6 * MS_PER_DAY;
/** Half-step of the central difference: much larger than the target precision, so the slope is far above the noise. */
const STEP_MS = MS_PER_DAY / 2;

/**
 * Instant in `[centre - WINDOW_MS, centre + WINDOW_MS]` where the distance is extreme. The distance is flat there
 * (a minimum is badly conditioned), so instead of comparing distances the bisection looks for the zero of the radial
 * velocity, estimated as a central difference over one day: its sign changes from negative to positive at the
 * perihelion (`sign` 1) and from positive to negative at the aphelion (`sign` -1). Stops within 1 second.
 */
function solveApsis(centre: number, sign: 1 | -1): number {
  let low = centre - WINDOW_MS;
  let high = centre + WINDOW_MS;
  while (high - low > 1000) {
    const mid = (low + high) / 2;
    const slope = sunDistanceAt(mid + STEP_MS) - sunDistanceAt(mid - STEP_MS);
    if (slope * sign < 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Perihelion and aphelion of a year, from the heliocentric distance of the VSOP87D theory used by the Sun kernel.
 * The distance is so flat near the apsides that the truncation error of the series (about 1e-7 AU in the slope)
 * moves the instants by up to about 1.5 hours against the USNO values (measured 2024-2026: 6 min to 95 min); the
 * distances agree to 3e-5 AU.
 */
export function apsides(year: number): Apsides {
  const at = (month: number, day: number, sign: 1 | -1): Apsis => {
    const time = solveApsis(Date.UTC(year, month, day, 12), sign);
    return { time, distanceAu: sunDistanceAt(time) };
  };
  return { perihelion: at(0, 3.5, 1), aphelion: at(6, 5, -1) };
}
