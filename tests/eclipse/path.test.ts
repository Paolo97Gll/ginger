import { describe, expect, it } from 'vitest';

import { getEclipseRecords } from '../../src/data/eclipses';
import { distanceKm, distanceToLineKm, eclipsePath, type GeoPoint, localCircumstances } from '../../src/eclipse';

const record = (year: number, month: number) => getEclipseRecords().find((r) => r.year === year && r.month === month);

/** "27 51.4" degrees and minutes to degrees. */
const deg = (degrees: number, minutes: number) => degrees + minutes / 60;
const point = (latitude: number, longitude: number): GeoPoint => ({ latitude, longitude });

// Reference values: F. Espenak, NASA GSFC path tables, https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/
// (SE<date><type>path.html), with the Delta T of each table; limits and central line at one instant of the table.
const REFERENCE = [
  {
    name: 'total 2024-04-08',
    year: 2024,
    month: 4,
    deltaT: 70.6,
    north: point(deg(20, 53.8), -deg(109, 30.6)),
    south: point(deg(19, 44.6), -deg(108, 1.5)),
    central: point(deg(20, 19.2), -deg(108, 45.8)),
    greatest: point(deg(25, 17.2), -deg(104, 8.3)),
    width: 197.5,
  },
  {
    name: 'total 2027-08-02',
    year: 2027,
    month: 8,
    deltaT: 71.7,
    north: point(deg(27, 51.4), deg(31, 44)),
    south: point(deg(25, 55.3), deg(30, 18.2)),
    central: point(deg(26, 53.3), deg(31, 0.8)),
    greatest: point(deg(25, 30.3), deg(33, 11)),
    width: 257.7,
  },
  {
    name: 'annular 2021-06-10 (Arctic)',
    year: 2021,
    month: 6,
    deltaT: 69.7,
    north: point(deg(74, 36.7), -deg(76, 13.4)),
    south: point(deg(74, 59), -deg(57, 25.2)),
    central: point(deg(75, 0.1), -deg(66, 20.4)),
    greatest: point(deg(80, 48.9), -deg(66, 46.8)),
    width: 526.8,
  },
  {
    name: 'hybrid 2023-04-20',
    year: 2023,
    month: 4,
    deltaT: 70.3,
    north: point(-deg(9, 55.9), deg(125, 45.6)),
    south: point(-deg(9, 36.4), deg(125, 27.4)),
    central: point(-deg(9, 46.2), deg(125, 36.5)),
    greatest: point(-deg(9, 35.7), deg(125, 46.8)),
    width: 49,
  },
  {
    name: 'total 2021-12-04 (Antarctica)',
    year: 2021,
    month: 12,
    deltaT: 69.8,
    north: point(-deg(77, 43.7), -deg(39, 11.5)),
    south: point(-deg(76, 5.7), -deg(54, 11)),
    central: point(-deg(77, 2.9), -deg(46, 51.6)),
    greatest: point(-deg(76, 47), -deg(46, 9.7)),
    width: 418.4,
  },
];

describe('eclipsePath against the NASA path tables', () => {
  it.each(REFERENCE)('$name', (reference) => {
    const path = eclipsePath(record(reference.year, reference.month), { deltaT: reference.deltaT });
    expect(distanceToLineKm(reference.central, path.central)).toBeLessThan(3);
    // NASA's "northern" limit is the southern one on the ground for some paths (as in the 2023 hybrid): either line.
    for (const edge of [reference.north, reference.south]) {
      expect(Math.min(distanceToLineKm(edge, path.north), distanceToLineKm(edge, path.south))).toBeLessThan(3);
    }
    expect(distanceKm(reference.greatest, path.greatest)).toBeLessThan(2.5);

    let nearest = 0;
    path.central.forEach((p, i) => {
      if (distanceKm(p, reference.greatest) < distanceKm(path.central[nearest], reference.greatest)) nearest = i;
    });
    expect(Math.abs(distanceKm(path.north[nearest], path.south[nearest]) - reference.width)).toBeLessThan(3);
  });
});

describe('eclipsePath near the poles', () => {
  it('measures the band square to the central line', () => {
    const path = eclipsePath(record(2021, 6), { deltaT: 69.7 });
    // At 11:00 UT the line passes 2 degrees from the pole; the NASA path table gives a width of 533 km there.
    const instant = Date.UTC(2021, 5, 10, 11);
    const gap = path.central.map((p) => Math.abs(p.time - instant));
    const i = gap.indexOf(Math.min(...gap));
    expect(Math.abs(distanceKm(path.north[i], path.south[i]) - 533)).toBeLessThan(3);
  });
});

describe('eclipsePath and the local circumstances', () => {
  // One in eight of the central eclipses of the catalog.
  const central = getEclipseRecords()
    .filter((r) => !r.type.startsWith('P'))
    .filter((_, i) => i % 8 === 0);

  it('is central on the line and not central just outside the limits', () => {
    for (const eclipse of central) {
      const path = eclipsePath(eclipse);
      for (let i = 30; i < path.central.length - 30; i += 40) {
        const centre = path.central[i];
        const local = localCircumstances(eclipse, centre);
        if (local.max.sun.elevation < 3) continue;
        expect(['total', 'annular']).toContain(local.kind);
        for (const edge of [path.north[i], path.south[i]]) {
          // A point slightly beyond the limit, along the same direction.
          const factor = 1.02 + 2 / Math.max(distanceKm(centre, edge), 3);
          const outside = localCircumstances(eclipse, {
            latitude: centre.latitude + (edge.latitude - centre.latitude) * factor,
            longitude: centre.longitude + (edge.longitude - centre.longitude) * factor,
          });
          if (distanceKm(centre, edge) < 400 && Math.abs(centre.latitude) < 70 && outside.max?.sun.elevation > 3) {
            expect(outside.kind).not.toBe(local.kind);
          }
        }
      }
    }
  });

  it('reaches the edge of the shadow where it grazes the Earth', () => {
    const eclipse = record(2195, 2);
    const path = eclipsePath(eclipse);
    path.central.forEach((centre, i) => {
      for (const edge of [path.north[i], path.south[i]]) {
        const outside = localCircumstances(eclipse, {
          latitude: centre.latitude + (edge.latitude - centre.latitude) * 1.1,
          longitude: centre.longitude + (edge.longitude - centre.longitude) * 1.1,
        });
        if (outside.max?.sun.elevation > 1) expect(outside.kind).not.toBe('annular');
      }
    });
  });

  it('has only the greatest point for partial and non-central eclipses', () => {
    for (const [year, month] of [
      [2025, 3],
      [2043, 4],
    ]) {
      const path = eclipsePath(record(year, month));
      expect(path.central).toEqual([]);
      expect(Number.isFinite(path.greatest.latitude)).toBe(true);
    }
  });

  it('keeps the longitudes continuous across the antimeridian', () => {
    for (const eclipse of central) {
      const path = eclipsePath(eclipse);
      for (let i = 1; i < path.central.length; i++) {
        expect(Math.abs(path.central[i].longitude - path.central[i - 1].longitude)).toBeLessThan(180);
      }
    }
  });
});
