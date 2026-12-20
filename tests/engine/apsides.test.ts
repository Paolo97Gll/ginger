import { describe, expect, it } from 'vitest';

import { apsides, APSIS_UNCERTAINTY_MS } from '../../src/engine';

/** The flat distance curve limits the instants of the truncated theory to about 1.5 h (see `apsides`). */
const TOLERANCE = APSIS_UNCERTAINTY_MS;

describe('apsides', () => {
  it.each([
    [2025, Date.UTC(2025, 0, 4, 13, 28), 0.98327, Date.UTC(2025, 6, 3, 19, 55), 1.01667],
    [2026, Date.UTC(2026, 0, 3, 17, 16), 0.98329, Date.UTC(2026, 6, 6, 17, 31), 1.01666],
  ])('matches the USNO values of %i', (year, perihelion, near, aphelion, far) => {
    const result = apsides(year);
    expect(Math.abs(result.perihelion.time - perihelion)).toBeLessThan(TOLERANCE);
    expect(Math.abs(result.aphelion.time - aphelion)).toBeLessThan(TOLERANCE);
    expect(Math.abs(result.perihelion.distanceAu - near)).toBeLessThan(0.0001);
    expect(Math.abs(result.aphelion.distanceAu - far)).toBeLessThan(0.0001);
  });

  it('has the perihelion before the aphelion, within the usual months', () => {
    for (const year of [1950, 2000, 2050, 2150]) {
      const { perihelion, aphelion } = apsides(year);
      expect(new Date(perihelion.time).getUTCMonth()).toBe(0);
      expect(new Date(aphelion.time).getUTCMonth()).toBe(6);
      expect(perihelion.distanceAu).toBeLessThan(aphelion.distanceAu);
    }
  });
});
