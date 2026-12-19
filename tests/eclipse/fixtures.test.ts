import { describe, expect, it } from 'vitest';

import { getEclipseRecords } from '../../src/data/eclipses';
import { localCircumstances } from '../../src/eclipse';
import reference from '../fixtures/eclipse/reference-de440.json';

interface FixtureEvent {
  ut: number;
  altitude: number;
  azimuth: number;
}

interface FixtureCase {
  id: string;
  date: string;
  lat: number;
  lon: number;
  elevation: number;
  deltaT: number;
  visible: boolean;
  kind: 'total' | 'annular' | 'partial';
  events: Record<'c1' | 'c2' | 'max' | 'c3' | 'c4', FixtureEvent | null>;
  magnitude: number;
  obscuration: number;
}

const cases = reference.cases as unknown as FixtureCase[];
const EVENTS = ['c1', 'c2', 'max', 'c3', 'c4'] as const;

/** Tolerances of the fixture header: 3 s up to 2100 (5 s for C2 and C3), 10 s after 2100. */
function timeTolerance(year: number, event: string): number {
  if (year > 2100) return 10;
  return event === 'c2' || event === 'c3' ? 5 : 3;
}

describe('eclipse fixtures (Skyfield, JPL DE440)', () => {
  const records = getEclipseRecords();

  it('has the cases', () => {
    expect(cases.length).toBeGreaterThanOrEqual(40);
  });

  for (const fixture of cases) {
    it(fixture.id, () => {
      const [year, month, day] = fixture.date.split('-').map(Number);
      const record = records.find((r) => r.year === year && r.month === month && r.day === day);
      expect(record, 'eclipse in the catalog').toBeDefined();
      const c = localCircumstances(
        record,
        { latitude: fixture.lat, longitude: fixture.lon, elevation: fixture.elevation },
        { deltaT: fixture.deltaT },
      );
      if (!fixture.visible) {
        expect(c.kind).toBe('none');
        return;
      }
      expect(c.kind).toBe(fixture.kind);
      // Madrid sees the partial phase of 2005-10-03 start 18 minutes before the validity window of the polynomials.
      if (fixture.id === '2005-10-03-madrid') expect(c.c1.extrapolated).toBe(true);
      expect(Math.abs(c.magnitude - fixture.magnitude)).toBeLessThan(0.002);
      expect(Math.abs(c.obscuration - fixture.obscuration)).toBeLessThan(0.003);
      for (const name of EVENTS) {
        const expected = fixture.events[name];
        const actual = c[name];
        if (!expected) {
          expect(actual, name).toBeNull();
          continue;
        }
        expect(actual, name).not.toBeNull();
        expect(Math.abs(actual.time - expected.ut) / 1000, `${name} time`).toBeLessThan(timeTolerance(year, name));
        expect(Math.abs(actual.sun.elevation - expected.altitude), `${name} altitude`).toBeLessThan(0.1);
        const azimuth = Math.abs(((actual.sun.azimuth - expected.azimuth + 540) % 360) - 180);
        expect(azimuth, `${name} azimuth`).toBeLessThan(0.1);
      }
    });
  }
});
