import { describe, expect, it } from 'vitest';

import { getEclipseRecords } from '../../src/data/eclipses';
import { localCircumstances, visibleMaximum } from '../../src/eclipse';

const at = (year: number, month: number, day: number, latitude: number, longitude: number, elevation = 0) =>
  localCircumstances(
    getEclipseRecords().find((r) => r.year === year && r.month === month && r.day === day),
    { latitude, longitude, elevation },
  );

describe('visible maximum', () => {
  it('takes the values at sunset when the maximum is below the horizon (Milan, 26 January 2028)', () => {
    const c = at(2028, 1, 26, 45.46, 9.19, 120);
    const seen = visibleMaximum(c);
    expect(c.obscuration).toBeCloseTo(0.81, 2);
    expect(seen.at).toBe('sunset');
    expect(seen.kind).toBe('partial');
    expect(seen.obscuration).toBeCloseTo(0.4, 2);
  });

  it('calls partial a totality wholly below the horizon', () => {
    const c = at(2027, 8, 2, -16, 100);
    expect(c.kind).toBe('total');
    expect(visibleMaximum(c)).toMatchObject({ kind: 'partial', at: 'sunset' });
  });

  it('keeps total a totality the Sun sets in', () => {
    const c = at(2027, 8, 2, -13, 91);
    expect([c.c2.sunUp, c.c3.sunUp]).toEqual([true, false]);
    expect(visibleMaximum(c)).toMatchObject({ kind: 'total', at: null });
  });

  it('leaves alone an eclipse with the maximum up', () => {
    const c = at(2027, 8, 2, 36.0143, -5.6044);
    expect(visibleMaximum(c)).toEqual({
      kind: 'total',
      magnitude: c.magnitude,
      obscuration: c.obscuration,
      at: null,
    });
  });
});
