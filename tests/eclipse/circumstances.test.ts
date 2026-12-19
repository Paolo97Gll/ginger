import { describe, expect, it } from 'vitest';

import { getEclipseRecords } from '../../src/data/eclipses';
import { localCircumstances, timingUncertaintySeconds } from '../../src/eclipse';
import { ECLIPSE_2026, ECLIPSE_2027, ECLIPSE_2200, greatestEclipsePlace } from './records';

const utc = (iso: string): number => Date.parse(`2026-08-12T${iso}Z`);

describe('local circumstances against USNO (2026-08-12, Delta T 74.0 s, 10 m)', () => {
  const options = { deltaT: 74 };

  it('Reykjavik: total eclipse, all five contacts within 2.5 s', () => {
    const c = localCircumstances(ECLIPSE_2026, { latitude: 64.15, longitude: -21.94, elevation: 10 }, options);
    expect(c.kind).toBe('total');
    // The totality is about 4 s shorter than USNO's (lunar limb and k conventions), so C2 and C3 get 2.5 s.
    expect(Math.abs(c.c1.time - utc('16:47:09.5'))).toBeLessThan(2000);
    expect(Math.abs(c.c2.time - utc('17:48:10.8'))).toBeLessThan(2500);
    expect(Math.abs(c.max.time - utc('17:48:42.0'))).toBeLessThan(2000);
    expect(Math.abs(c.c3.time - utc('17:49:15.0'))).toBeLessThan(2500);
    expect(Math.abs(c.c4.time - utc('18:47:34.0'))).toBeLessThan(2000);
    expect(c.magnitude).toBeGreaterThan(1);
    expect(c.obscuration).toBe(1);
    expect(c.centralDuration).toBeGreaterThan(55);
    expect(c.centralDuration).toBeLessThan(70);
    expect(c.visible).toBe(true);
  });

  it('Valencia: C1 and maximum within 2 s, sunset during the eclipse', () => {
    const c = localCircumstances(ECLIPSE_2026, { latitude: 39.47, longitude: -0.38, elevation: 10 }, options);
    expect(c.kind).toBe('total');
    expect(Math.abs(c.c1.time - utc('17:38:21.6'))).toBeLessThan(2000);
    expect(Math.abs(c.max.time - utc('18:32:55.2'))).toBeLessThan(2000);
    expect(c.sunset).not.toBeNull();
    expect(c.sunset).toBeGreaterThan(c.max.time);
    expect(c.sunset).toBeLessThan(c.c4.time);
    expect(c.sunrise).toBeNull();
    expect(c.c4.sunUp).toBe(false);
    expect(c.max.sunUp).toBe(true);
    expect(c.max.sun.elevation).toBeGreaterThan(3);
    expect(c.max.sun.elevation).toBeLessThan(6);
    expect(c.max.sun.azimuth).toBeGreaterThan(280);
    expect(c.max.sun.azimuth).toBeLessThan(290);
  });

  it('Barcelona: partial, C1 and maximum within 2 s', () => {
    const c = localCircumstances(ECLIPSE_2026, { latitude: 41.39, longitude: 2.17, elevation: 10 }, options);
    expect(c.kind).toBe('partial');
    expect(c.c2).toBeNull();
    expect(c.c3).toBeNull();
    expect(c.centralDuration).toBe(0);
    expect(Math.abs(c.c1.time - utc('17:35:01.1'))).toBeLessThan(2000);
    expect(Math.abs(c.max.time - utc('18:29:12.8'))).toBeLessThan(2000);
    expect(c.magnitude).toBeGreaterThan(0.99);
    expect(c.magnitude).toBeLessThan(1);
    expect(c.obscuration).toBeGreaterThan(0.99);
  });

  it('uses the runtime Delta T: one second of Delta T moves the UT times by about one second', () => {
    const place = { latitude: 41.39, longitude: 2.17, elevation: 10 };
    const a = localCircumstances(ECLIPSE_2026, place, { deltaT: 74 });
    const b = localCircumstances(ECLIPSE_2026, place, { deltaT: 75 });
    expect(a.deltaT).toBe(74);
    expect(a.max.time - b.max.time).toBeGreaterThan(500);
    expect(a.max.time - b.max.time).toBeLessThan(2500);
  });
});

describe('greatest eclipse of the catalog', () => {
  it('reproduces the catalog magnitude (the diameter ratio) of the hand-entered eclipses under the axis', () => {
    for (const record of [ECLIPSE_2026, ECLIPSE_2027, ECLIPSE_2200]) {
      const place = greatestEclipsePlace(record, 70);
      const c = localCircumstances(record, place, { deltaT: 70 });
      expect(c.kind).toBe('total');
      // The local magnitude is (1 + r) / 2 for the diameter ratio r that the catalog lists.
      expect(c.magnitude).toBeCloseTo((1 + record.magnitude) / 2, 2);
      expect(c.c2.time).toBeLessThan(c.max.time);
      expect(c.c3.time).toBeGreaterThan(c.max.time);
    }
  });

  it('2027-08-02 has a totality of about 6 minutes 23 seconds near Luxor', () => {
    const c = localCircumstances(ECLIPSE_2027, { latitude: 25.52, longitude: 33.19 }, { deltaT: 71.7 });
    expect(c.centralDuration).toBeGreaterThan(375);
    expect(c.centralDuration).toBeLessThan(392);
  });

  it('reproduces the catalog magnitude of every central eclipse (2000-2200) under the axis', () => {
    let checked = 0;
    for (const record of getEclipseRecords()) {
      if (!/^[TAH]/.test(record.type) || Math.abs(record.gamma) > 0.85) continue;
      const label = `${record.year}-${record.month}-${record.day}`;
      const place = greatestEclipsePlace(record, record.dt);
      const c = localCircumstances(record, place, { deltaT: record.dt });
      // Paths narrower than about 60 km are too thin for the spherical approximation of the helper place.
      if (Math.abs(record.l2[0]) > 0.01) {
        expect(['total', 'annular'], label).toContain(c.kind);
        expect(c.magnitude, label).toBeCloseTo((1 + record.magnitude) / 2, 2);
      } else expect(Math.abs(c.magnitude - (1 + record.magnitude) / 2), label).toBeLessThan(0.01);
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
  });
});

describe('invariants', () => {
  const places: { latitude: number; longitude: number; elevation: number }[] = [];
  for (let latitude = -90; latitude <= 90; latitude += 22.5)
    for (let longitude = -180; longitude < 180; longitude += 45) places.push({ latitude, longitude, elevation: 120 });

  it('orders the contacts and keeps the numbers finite and in range over the whole catalog', () => {
    let central = 0;
    let partial = 0;
    let violations = 0;
    const check = (condition: boolean): void => {
      if (!condition) violations++;
    };
    for (const record of getEclipseRecords()) {
      for (const place of places) {
        const c = localCircumstances(record, place);
        if (c.kind === 'none') {
          check(!c.visible && c.c1 === null && c.magnitude === 0 && c.obscuration === 0);
          continue;
        }
        check(c.c1.time < c.max.time && c.max.time < c.c4.time);
        check(c.magnitude > 0 && c.obscuration > 0 && c.obscuration <= 1 && c.partialDuration > 0);
        for (const contact of [c.c1, c.c2, c.max, c.c3, c.c4]) {
          if (!contact) continue;
          const numbers = [
            contact.time,
            contact.sun.azimuth,
            contact.sun.elevation,
            contact.positionAngle,
            contact.vertexAngle,
          ];
          check(numbers.every(Number.isFinite));
          check(contact.positionAngle >= 0 && contact.positionAngle < 360);
          check(contact.vertexAngle >= 0 && contact.vertexAngle < 360);
        }
        if (c.kind === 'partial') {
          partial++;
          check(c.c2 === null && c.c3 === null && c.magnitude < 1.0000001);
          if (c.magnitude < 0.9) check(c.obscuration < c.magnitude);
        } else {
          central++;
          check(c.c1.time < c.c2.time && c.c2.time < c.max.time && c.max.time < c.c3.time && c.c3.time < c.c4.time);
          check(c.centralDuration > 0);
          if (c.kind === 'total') check(c.magnitude >= 1 && c.obscuration === 1);
          else check(c.magnitude < 1 && c.obscuration < 1);
        }
      }
    }
    expect(violations).toBe(0);
    expect(central).toBeGreaterThan(100);
    expect(partial).toBeGreaterThan(1000);
  });

  it('has no central contacts outside the central path', () => {
    // 5 degrees away from the axis of the 2027 total eclipse in latitude: partial only.
    const centre = greatestEclipsePlace(ECLIPSE_2027, 71);
    const c = localCircumstances(ECLIPSE_2027, { latitude: centre.latitude + 5, longitude: centre.longitude });
    expect(c.kind).toBe('partial');
    expect(c.c2).toBeNull();
    expect(c.c3).toBeNull();
  });

  it('works at the poles and in both hemispheres without NaN', () => {
    for (const record of [ECLIPSE_2026, ECLIPSE_2027, ECLIPSE_2200]) {
      for (const latitude of [-90, -89.99, -60, 0, 60, 89.99, 90]) {
        for (const longitude of [-180, -90, 0, 90, 180, 360]) {
          const c = localCircumstances(record, { latitude, longitude });
          expect(Number.isNaN(c.magnitude + c.obscuration + c.partialDuration + c.centralDuration)).toBe(false);
          if (c.kind !== 'none') {
            expect(Number.isFinite(c.max.sun.azimuth)).toBe(true);
            expect(Number.isFinite(c.max.vertexAngle)).toBe(true);
          }
        }
      }
    }
    expect(localCircumstances(ECLIPSE_2026, { latitude: 90, longitude: 0 }).kind).toBe('partial');
    expect(localCircumstances(ECLIPSE_2026, { latitude: -90, longitude: 0 }).kind).toBe('none');
    // Southern hemisphere: the shadow of a catalog eclipse with negative gamma runs over the south.
    const southern = getEclipseRecords().find((r) => r.gamma < -0.5 && r.type.startsWith('T'));
    const place = greatestEclipsePlace(southern, 70);
    expect(place.latitude).toBeLessThan(0);
    expect(localCircumstances(southern, place, { deltaT: 70 }).kind).toBe('total');
  });

  it('is continuous across the antimeridian and treats longitudes modulo 360', () => {
    const east = localCircumstances(ECLIPSE_2027, { latitude: 10, longitude: 179.999 });
    const west = localCircumstances(ECLIPSE_2027, { latitude: 10, longitude: -179.999 });
    expect(Math.abs(east.max.time - west.max.time)).toBeLessThan(1000);
    expect(Math.abs(east.magnitude - west.magnitude)).toBeLessThan(0.001);
    const a = localCircumstances(ECLIPSE_2027, { latitude: 10, longitude: 180 });
    const b = localCircumstances(ECLIPSE_2027, { latitude: 10, longitude: -180 });
    const c = localCircumstances(ECLIPSE_2027, { latitude: 10, longitude: 540 });
    expect(a.max.time).toBe(b.max.time);
    expect(a.max.time).toBe(c.max.time);
  });

  it('changes with elevation but only slightly', () => {
    const sea = localCircumstances(ECLIPSE_2027, { latitude: 40, longitude: 20, elevation: 0 });
    const high = localCircumstances(ECLIPSE_2027, { latitude: 40, longitude: 20, elevation: 3000 });
    expect(Math.abs(sea.max.time - high.max.time)).toBeLessThan(5000);
    expect(sea.max.time).not.toBe(high.max.time);
  });

  it('is deterministic', () => {
    const place = { latitude: 45.8, longitude: 8.8, elevation: 380 };
    expect(localCircumstances(ECLIPSE_2027, place)).toEqual(localCircumstances(ECLIPSE_2027, place));
  });

  it('puts the Moon on the western limb at the first contact (position angle between 180 and 360)', () => {
    const c = localCircumstances(ECLIPSE_2027, { latitude: 35, longitude: 30 });
    expect(c.c1.positionAngle).toBeGreaterThan(180);
    expect(c.c4.positionAngle).toBeLessThan(180);
  });

  it('flags contacts found by extrapolating the polynomials beyond their window', () => {
    let extrapolated = 0;
    for (const record of getEclipseRecords().slice(0, 40)) {
      for (const place of places) {
        const c = localCircumstances(record, place);
        if (c.kind !== 'none' && (c.c1.extrapolated || c.c4.extrapolated)) extrapolated++;
      }
    }
    expect(extrapolated).toBeGreaterThan(0);
  });
});

describe('timing uncertainty', () => {
  it('is about a second now and grows with the distance in time', () => {
    expect(timingUncertaintySeconds(2020)).toBe(1);
    expect(timingUncertaintySeconds(2026)).toBe(1);
    expect(timingUncertaintySeconds(2100)).toBeGreaterThan(5);
    expect(timingUncertaintySeconds(2200)).toBeGreaterThan(timingUncertaintySeconds(2100));
    expect(timingUncertaintySeconds(2200)).toBeLessThan(120);
    expect(localCircumstances(ECLIPSE_2200, { latitude: 10, longitude: 10 }).uncertaintySeconds).toBeGreaterThan(30);
  });
});
