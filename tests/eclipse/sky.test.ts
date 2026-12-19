import { describe, expect, it } from 'vitest';

import { defaultDeltaT, EclipseCatalog, eclipseSkyAt, localCircumstances } from '../../src/eclipse';
import { ECLIPSE_2026, ECLIPSE_2027, greatestEclipsePlace } from './records';

const total = localCircumstances(ECLIPSE_2027, { latitude: 25.52, longitude: 33.19 }, { deltaT: 71.7 });
const partial = localCircumstances(ECLIPSE_2026, { latitude: 41.39, longitude: 2.17 }, { deltaT: 74 });

const annularRecord = new EclipseCatalog().list().find((e) => e.record.year === 2028 && e.record.month === 1)!.record;
const annularPlace = greatestEclipsePlace(annularRecord, defaultDeltaT(annularRecord));
const annular = localCircumstances(annularRecord, annularPlace);

describe('eclipseSkyAt', () => {
  it('has the expected kinds of fixture', () => {
    expect([total.kind, partial.kind, annular.kind]).toEqual(['total', 'partial', 'annular']);
  });

  it('reproduces the local magnitude at the maximum from the separation', () => {
    for (const c of [total, partial, annular]) {
      const sky = eclipseSkyAt(c, c.max.time);
      const ratio = sky.moonRadius / sky.sunRadius;
      // magnitude = (1 + ratio - separation) / 2 in Sun radii
      expect((1 + ratio - sky.separation) / 2).toBeCloseTo(c.magnitude, 9);
      expect(sky.magnitude).toBeCloseTo(c.magnitude, 9);
      expect(sky.obscuration).toBeCloseTo(c.obscuration, 9);
    }
  });

  it('puts the discs in external contact at C1 and C4', () => {
    for (const c of [total, partial, annular])
      for (const contact of [c.c1, c.c4]) {
        const sky = eclipseSkyAt(c, contact.time);
        expect(sky.separation).toBeCloseTo(1 + sky.moonRadius / sky.sunRadius, 4);
        expect(sky.magnitude).toBeCloseTo(0, 4);
      }
  });

  it('puts the discs in internal contact at C2 and C3 of a central eclipse', () => {
    for (const c of [total, annular])
      for (const contact of [c.c2, c.c3]) {
        const sky = eclipseSkyAt(c, contact.time);
        expect(sky.separation).toBeCloseTo(Math.abs(1 - sky.moonRadius / sky.sunRadius), 4);
      }
    expect(eclipseSkyAt(total, total.max.time).moonRadius).toBeGreaterThan(
      eclipseSkyAt(total, total.max.time).sunRadius,
    );
    const a = eclipseSkyAt(annular, annular.max.time);
    expect(a.moonRadius).toBeLessThan(a.sunRadius);
  });

  it('uses realistic angular radii', () => {
    const sky = eclipseSkyAt(total, total.max.time);
    expect(sky.sunRadius).toBeGreaterThan(0.26);
    expect(sky.sunRadius).toBeLessThan(0.28);
    expect(sky.moonRadius / sky.sunRadius).toBeGreaterThan(0.93);
    expect(sky.moonRadius / sky.sunRadius).toBeLessThan(1.08);
  });

  it('agrees with the contact angles and the Sun position', () => {
    const sky = eclipseSkyAt(partial, partial.max.time);
    expect(sky.positionAngle).toBeCloseTo(partial.max.positionAngle, 6);
    expect(sky.vertexAngle).toBeCloseTo(partial.max.vertexAngle, 6);
    expect(sky.sun.azimuth).toBeCloseTo(partial.max.sun.azimuth, 6);
    expect(sky.sunUp).toBe(partial.max.sunUp);
  });

  it('clamps outside C1 to C4 and returns null when nothing is seen', () => {
    expect(eclipseSkyAt(total, total.c1.time - 3_600_000).time).toBe(total.c1.time);
    expect(eclipseSkyAt(total, total.c4.time + 3_600_000).time).toBe(total.c4.time);
    const none = localCircumstances(ECLIPSE_2027, { latitude: -60, longitude: -120 }, { deltaT: 71.7 });
    expect(none.kind).toBe('none');
    expect(eclipseSkyAt(none, 0)).toBeNull();
  });

  it('is finite near the poles and the antimeridian', () => {
    const catalog = new EclipseCatalog();
    const places = [
      { latitude: 89.5, longitude: 10 },
      { latitude: -89.5, longitude: 170 },
      { latitude: 60, longitude: 179.99 },
      { latitude: -20, longitude: -179.99 },
      { latitude: 0, longitude: 180 },
    ];
    let seen = 0;
    for (const entry of catalog.list().slice(0, 120))
      for (const place of places) {
        const c = catalog.circumstances(entry.index, place);
        if (c.kind === 'none') continue;
        for (const f of [0, 0.25, 0.5, 0.75, 1]) {
          const sky = eclipseSkyAt(c, c.c1.time + f * (c.c4.time - c.c1.time));
          seen++;
          for (const v of [sky.sun.azimuth, sky.sun.elevation, sky.separation, sky.positionAngle, sky.vertexAngle])
            expect(Number.isFinite(v)).toBe(true);
        }
      }
    expect(seen).toBeGreaterThan(20);
  });
});
