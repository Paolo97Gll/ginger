/** Result of {@link deltaT}. */
export interface DeltaT {
  /** TT - UT1 in seconds. */
  seconds: number;
  /** True when the value is an extrapolation (after 2100) and may be off by tens of seconds. */
  uncertain: boolean;
}

/** Last year for which the Espenak-Meeus polynomial is considered a forecast rather than a guess. */
const LAST_CERTAIN_YEAR = 2100;

const MS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JD = 2_440_587.5;
const J2000_JD = 2_451_545;

/** Decimal year (for example 2026.5) of an epoch in milliseconds. */
export function decimalYear(timeMs: number): number {
  return 2000 + (timeMs / MS_PER_DAY + UNIX_EPOCH_JD - J2000_JD) / 365.2425;
}

/**
 * Delta T = TT - UT1, from the Espenak and Meeus polynomial expressions (NASA Eclipse Web Site), valid from -1999
 * to +3000. Between 1900 and 2005 it is an approximation of the observed values (a few tenths of a second);
 * after 2005 it is a forecast, flagged `uncertain` beyond 2100.
 *
 * @param year decimal year, for example 2026.25
 */
export function deltaT(year: number): DeltaT {
  return { seconds: deltaTSeconds(year), uncertain: year > LAST_CERTAIN_YEAR };
}

/** Delta T in seconds; same polynomials as {@link deltaT} without the allocation. */
export function deltaTSeconds(y: number): number {
  let u: number;
  if (y < -500) {
    u = (y - 1820) / 100;
    return -20 + 32 * u * u;
  }
  if (y < 500) {
    u = y / 100;
    return (
      10583.6 +
      u * (-1014.41 + u * (33.78311 + u * (-5.952053 + u * (-0.1798452 + u * (0.022174192 + u * 0.0090316521)))))
    );
  }
  if (y < 1600) {
    u = (y - 1000) / 100;
    return (
      1574.2 +
      u * (-556.01 + u * (71.23472 + u * (0.319781 + u * (-0.8503463 + u * (-0.005050998 + u * 0.0083572073)))))
    );
  }
  if (y < 1700) {
    u = y - 1600;
    return 120 + u * (-0.9808 + u * (-0.01532 + u / 7129));
  }
  if (y < 1800) {
    u = y - 1700;
    return 8.83 + u * (0.1603 + u * (-0.0059285 + u * (0.00013336 - u / 1_174_000)));
  }
  if (y < 1860) {
    u = y - 1800;
    return (
      13.72 +
      u *
        (-0.332447 +
          u *
            (0.0068612 +
              u * (0.0041116 + u * (-0.00037436 + u * (0.0000121272 + u * (-0.0000001699 + u * 0.000000000875))))))
    );
  }
  if (y < 1900) {
    u = y - 1860;
    return 7.62 + u * (0.5737 + u * (-0.251754 + u * (0.01680668 + u * (-0.0004473624 + u / 233_174))));
  }
  if (y < 1920) {
    u = y - 1900;
    return -2.79 + u * (1.494119 + u * (-0.0598939 + u * (0.0061966 - u * 0.000197)));
  }
  if (y < 1941) {
    u = y - 1920;
    return 21.2 + u * (0.84493 + u * (-0.0761 + u * 0.0020936));
  }
  if (y < 1961) {
    u = y - 1950;
    return 29.07 + u * (0.407 + u * (-1 / 233 + u / 2547));
  }
  if (y < 1986) {
    u = y - 1975;
    return 45.45 + u * (1.067 + u * (-1 / 260 - u / 718));
  }
  if (y < 2005) {
    u = y - 2000;
    return 63.86 + u * (0.3345 + u * (-0.060374 + u * (0.0017275 + u * (0.000651814 + u * 0.00002373599))));
  }
  if (y < 2050) {
    u = y - 2000;
    return 62.92 + u * (0.32217 + u * 0.005589);
  }
  u = (y - 1820) / 100;
  if (y < 2150) {
    return -20 + 32 * u * u - 0.5628 * (2150 - y);
  }
  return -20 + 32 * u * u;
}
