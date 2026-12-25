import { describe, expect, it } from 'vitest';

import { type EclipseRecord, getEclipseRecords } from '../../src/data/eclipses';
import {
  destination,
  distanceKm,
  distanceToLineKm,
  eclipsePath,
  type GeoPoint,
  localCircumstances,
  type ObscurationContour,
  obscurationContours,
  visibleObscuration,
} from '../../src/eclipse';

const record = (year: number, month: number) => getEclipseRecords().find((r) => r.year === year && r.month === month);
const name = (r: EclipseRecord) => `${r.year}-${r.month} ${r.type}`;

// One in sixteen of the catalog, with partial, non-central, polar and antimeridian eclipses added.
const SAMPLE = [
  ...getEclipseRecords().filter((_, i) => i % 16 === 0),
  record(2025, 3), // partial, around the north pole
  record(2043, 4), // total, not central
  record(2021, 6), // annular in the Arctic
  record(2021, 12), // total in Antarctica
  record(2024, 4), // total across the Pacific
];
const contoursOf = new Map(SAMPLE.map((r) => [r, obscurationContours(r)]));

/** Whether a point is inside the zone, closed along its pole, in longitude and latitude. */
function inZone({ rings }: ObscurationContour, { longitude, latitude }: GeoPoint): boolean {
  return rings.some(({ points, pole }) => {
    const ring = points.map((p) => [p.longitude, p.latitude]);
    if (pole) ring.push([ring[ring.length - 1][0], pole], [ring[0][0], pole]);
    return [-360, 0, 360].some((shift) => {
      const x = longitude + shift;
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[i];
        const [bx, by] = ring[j];
        if (ay > latitude !== by > latitude && x < ax + ((bx - ax) * (latitude - ay)) / (by - ay)) inside = !inside;
      }
      return inside;
    });
  });
}

describe('visibleObscuration', () => {
  it('is the local obscuration when the Sun is up at the maximum', () => {
    const eclipse = record(2027, 8);
    for (const place of [
      { latitude: 45.46, longitude: 9.19 },
      { latitude: 25.7, longitude: 32.6 },
      { latitude: 60, longitude: 0 },
    ]) {
      const seen = visibleObscuration(eclipse, place);
      expect(seen.atMaximum).toBe(true);
      expect(seen.obscuration).toBeCloseTo(localCircumstances(eclipse, place).obscuration, 4);
    }
  });

  it('is the value at sunset when the maximum comes later', () => {
    const eclipse = record(2026, 8);
    const rome = { latitude: 41.9, longitude: 12.5 };
    const local = localCircumstances(eclipse, rome);
    expect(local.max.sunUp).toBe(false);
    const seen = visibleObscuration(eclipse, rome);
    expect(seen.atMaximum).toBe(false);
    expect(seen.obscuration).toBeGreaterThan(0.5);
    expect(seen.obscuration).toBeLessThan(local.obscuration);
  });

  it('is zero where the eclipse happens at night or not at all', () => {
    expect(visibleObscuration(record(2024, 4), { latitude: 35, longitude: 105 }).obscuration).toBe(0);
  });
});

describe('obscurationContours', () => {
  it('gives the levels reached and no other', () => {
    for (const eclipse of SAMPLE) {
      const peak = visibleObscuration(eclipse, eclipsePath(eclipse).greatest).obscuration;
      expect(
        contoursOf.get(eclipse).map((c) => c.level),
        name(eclipse),
      ).toEqual([0, 25, 50, 75].filter((level) => peak > level / 100));
    }
  });

  it('stops at 25 for a maximum between 25 and 50 per cent', () => {
    const eclipse = getEclipseRecords().find((r) => {
      if (!r.type.startsWith('P')) return false;
      const peak = visibleObscuration(r, eclipsePath(r).greatest).obscuration;
      return peak > 0.3 && peak < 0.45;
    });
    expect(obscurationContours(eclipse).map((c) => c.level)).toEqual([0, 25]);
  });

  it('runs along points with the value of its level', () => {
    for (const eclipse of SAMPLE) {
      for (const { level, rings } of contoursOf.get(eclipse)) {
        for (const { points } of rings) {
          for (let i = 0; i < points.length; i += 7) {
            const local = localCircumstances(eclipse, points[i]);
            // On the horizon the value may jump, with no point having the level itself.
            if (!(local.max?.sun.elevation > 1) || level === 0) continue;
            expect(Math.abs(local.obscuration - level / 100), `${name(eclipse)} ${level}`).toBeLessThan(0.001);
          }
        }
      }
    }
  });

  it('has the zone on one side of the line and the rest on the other', () => {
    for (const eclipse of SAMPLE) {
      for (const contour of contoursOf.get(eclipse)) {
        const level = contour.level / 100;
        for (let latitude = -87; latitude <= 87; latitude += 9) {
          for (let longitude = -179; longitude < 180; longitude += 9) {
            const value = visibleObscuration(eclipse, { latitude, longitude }).obscuration;
            // Too close to the line to tell, given the straight segments between its points.
            if (level > 0 && Math.abs(value - level) < 0.01) continue;
            // Nor on the line itself, where the value may jump.
            if (contour.rings.some(({ points }) => distanceToLineKm({ latitude, longitude }, points) < 30)) continue;
            expect(inZone(contour, { latitude, longitude }), `${name(eclipse)} ${contour.level}`).toBe(value > level);
          }
        }
        for (const { points } of contour.rings) {
          // 30 km on either side of the middle of a segment, where the Sun is well up.
          for (let i = 1; i < points.length; i += 11) {
            const [a, b] = [points[i - 1], points[i]];
            const middle = { latitude: (a.latitude + b.latitude) / 2, longitude: (a.longitude + b.longitude) / 2 };
            const local = localCircumstances(eclipse, middle);
            if (!(local.max?.sun.elevation > 10) || Math.abs(middle.latitude) > 75 || distanceKm(a, b) > 200) continue;
            const along = Math.atan2(
              (b.longitude - a.longitude) * Math.cos((middle.latitude * Math.PI) / 180),
              b.latitude - a.latitude,
            );
            const sides = [-1, 1].map(
              (side) =>
                visibleObscuration(eclipse, destination(middle, along + (side * Math.PI) / 2, 30)).obscuration > level,
            );
            expect(sides[0], `${name(eclipse)} ${contour.level}`).not.toBe(sides[1]);
          }
        }
      }
    }
  }, 30_000);

  it('nests the zones', () => {
    for (const eclipse of SAMPLE) {
      const contours = contoursOf.get(eclipse);
      for (let k = 1; k < contours.length; k++) {
        for (const { points } of contours[k].rings) {
          for (let i = 0; i < points.length; i += 9) {
            // Where the value jumps at the horizon the lines run together: only points with the Sun up tell.
            if (!(localCircumstances(eclipse, points[i]).max?.sun.elevation > 1)) continue;
            expect(inZone(contours[k - 1], points[i]), `${name(eclipse)} ${contours[k].level}`).toBe(true);
          }
        }
      }
    }
  });

  it('closes the rings, with continuous longitudes and the right pole', () => {
    let poles = 0;
    let beyondAntimeridian = 0;
    for (const eclipse of SAMPLE) {
      for (const { level, rings } of contoursOf.get(eclipse)) {
        for (const { points, pole } of rings) {
          const first = points[0];
          const last = points[points.length - 1];
          expect(last.latitude).toBeCloseTo(first.latitude, 9);
          expect(last.longitude - first.longitude).toBeCloseTo(
            pole ? 360 * Math.sign(last.longitude - first.longitude) : 0,
            9,
          );
          for (let i = 1; i < points.length; i++) {
            expect(Math.abs(points[i].longitude - points[i - 1].longitude)).toBeLessThan(180);
          }
          if (points.some((p) => Math.abs(p.longitude) > 180)) beyondAntimeridian++;
          if (pole) {
            poles++;
            const near = visibleObscuration(eclipse, { latitude: pole * 0.999, longitude: 0 });
            expect(near.obscuration, `${name(eclipse)} ${level}`).toBeGreaterThan(level / 100);
          }
        }
      }
    }
    expect(poles).toBeGreaterThan(0);
    expect(beyondAntimeridian).toBeGreaterThan(0);
  });
});
