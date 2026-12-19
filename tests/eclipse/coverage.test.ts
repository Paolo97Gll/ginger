import { describe, expect, it } from 'vitest';

import { coverage } from '../../src/eclipse';

describe('coverage', () => {
  it('is zero when the discs do not overlap', () => {
    expect(coverage(2, 1.02, -0.01)).toEqual({ magnitude: 0, obscuration: 0 });
  });

  it('matches the lens area of two equal discs', () => {
    // Radii 1 and 1 (penumbra 2, umbra 0) at distance 1: lens area 2 pi / 3 - sqrt(3) / 2 over the Sun's area pi.
    const { magnitude, obscuration } = coverage(1, 2, 0);
    expect(magnitude).toBeCloseTo(0.5, 12);
    expect(obscuration).toBeCloseTo(2 / 3 - Math.sqrt(3) / (2 * Math.PI), 12);
  });

  it('is complete for a total eclipse and the area ratio for an annular one', () => {
    // Sun radius 1, Moon radius 1.05 (umbra -0.05) and 0.95 (umbra +0.05) centred on the Sun.
    expect(coverage(0, 2.05, -0.05).obscuration).toBe(1);
    expect(coverage(0, 2.05, -0.05).magnitude).toBeCloseTo(1.025, 12);
    const annular = coverage(0, 1.95, 0.05);
    expect(annular.obscuration).toBeCloseTo(0.95 ** 2, 12);
    expect(annular.magnitude).toBeCloseTo(0.975, 12);
  });

  it('keeps the obscuration below the magnitude for partial phases', () => {
    for (let m = 0.02; m < 0.98; m += 0.01) {
      const distance = 2.02 - m * 2.04;
      const { magnitude, obscuration } = coverage(distance, 2.02, 0.02);
      expect(magnitude).toBeCloseTo(m, 6);
      expect(obscuration).toBeLessThan(magnitude);
      expect(obscuration).toBeGreaterThan(0);
    }
  });
});
