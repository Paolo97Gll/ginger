// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { getEclipseRecords } from '../../src/data/eclipses';
import { eclipsePath, grazingBand, localCircumstances, obscurationContours } from '../../src/eclipse';
import { eclipseGeoJson } from '../../src/map/eclipseGeoJson';
import { nightGeoJson } from '../../src/map/night';
import { offlineMapStyle } from '../../src/map/offlineStyle';
import { mapStyle } from '../../src/map/style';

const record = (year: number, month: number) => getEclipseRecords().find((r) => r.year === year && r.month === month);
const geoJson = (year: number, month: number) => {
  const eclipse = record(year, month);
  return eclipseGeoJson(eclipsePath(eclipse), obscurationContours(eclipse));
};

describe('eclipseGeoJson zones', () => {
  it('adds a zone and a contour per level under the path', () => {
    const features = geoJson(2027, 8).features.map((f) => [f.properties.kind, f.properties.level]);
    expect(features).toEqual([
      ...[0, 25, 50, 75].flatMap((level) => [
        ['zone', level],
        ['contour', level],
      ]),
      ['band', undefined],
      ['limit', undefined],
      ['central', undefined],
    ]);
  });

  it('closes a zone along its pole, but not its contour line', () => {
    // A partial eclipse around the north pole.
    const { features } = geoJson(2025, 3);
    const coordinates = (kind: string) =>
      features.find((f) => f.properties.kind === kind && f.properties.level === 0).geometry.coordinates;
    const zone = (coordinates('zone') as number[][][][])[0][0];
    const lines = coordinates('contour') as number[][][];
    expect(zone.filter(([, lat]) => lat === 90)).toHaveLength(2);
    expect(zone[zone.length - 1]).toEqual(zone[0]);
    // The contour comes within 5 degrees of the pole, where the map cuts its data: nothing is drawn beyond the edge.
    const [contour] = obscurationContours(record(2025, 3))[0].rings;
    expect(Math.max(...contour.points.map((p) => p.latitude))).toBeGreaterThan(85.05);
    expect(Math.max(...lines.flat().map(([, lat]) => lat))).toBe(85);
    expect(Math.max(...zone.map(([, lat]) => lat).filter((lat) => lat < 90))).toBe(85);
  });
});

describe('eclipseGeoJson band', () => {
  /** Even-odd rule on longitude and latitude, for any whole turn of the longitude. */
  const holds = (ring: number[][], longitude: number, latitude: number) =>
    [-720, -360, 0, 360, 720].some((turn) => {
      const x = longitude + turn;
      let inside = false;
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        if (ay > latitude !== by > latitude && x < ax + ((bx - ax) * (latitude - ay)) / (by - ay)) inside = !inside;
      }
      return inside;
    });

  it('holds the central line and not the far pole when it goes round a pole', () => {
    // All the central eclipses of the catalog whose band holds a pole.
    const polar = [
      [2021, 6],
      [2094, 1],
      [2097, 11],
      [2102, 7],
      [2112, 1],
      [2191, 10],
    ];
    for (const [year, month] of polar) {
      const eclipse = record(year, month);
      const path = eclipsePath(eclipse);
      const band = eclipseGeoJson(path).features.find((f) => f.properties.kind === 'band');
      const ring = (band.geometry.coordinates as number[][][][])[0][0];
      expect(ring.filter(([, lat]) => Math.abs(lat) === 90)).toHaveLength(2);
      expect(Math.max(...ring.map(([lon]) => Math.abs(lon)))).toBeLessThanOrEqual(540);
      for (let i = 20; i < path.central.length - 20; i += 20) {
        const { longitude, latitude } = path.central[i];
        const id = `${eclipse.year}-${eclipse.month} ${i}`;
        if (Math.abs(latitude) < 84) expect(holds(ring, longitude, latitude), id).toBe(true);
      }
      const { greatest } = path;
      expect(holds(ring, greatest.longitude, -Math.sign(greatest.latitude) * 80), `${eclipse.year} far`).toBe(false);
    }
  });

  it('leaves the far side of the 2021 polar band empty', () => {
    const band = geoJson(2021, 6).features.find((f) => f.properties.kind === 'band');
    const ring = (band.geometry.coordinates as number[][][][])[0][0];
    // Greenland is east of the band and northern Alaska west of it; Ellesmere Island is inside.
    expect(holds(ring, -40, 75)).toBe(false);
    expect(holds(ring, -120, 70)).toBe(false);
    expect(holds(ring, -66.3, 75)).toBe(true);
  });

  it('draws the eclipses with a single limit without folds', () => {
    const grazing = getEclipseRecords()
      .filter((r) => !r.type.startsWith('P'))
      .map((eclipse) => ({ eclipse, path: eclipsePath(eclipse) }))
      .map(({ eclipse, path }) => ({ eclipse, path, rings: grazingBand(eclipse, path) }))
      .filter(({ rings }) => rings.length);
    expect(grazing.map(({ eclipse }) => `${eclipse.year}-${eclipse.month}`)).toEqual([
      '2003-5',
      '2044-2',
      '2101-2',
      '2120-7',
      '2166-8',
      '2177-1',
      '2185-7',
      '2195-2',
      '2195-8',
    ]);
    for (const { eclipse, path, rings } of grazing) {
      expect(rings).toHaveLength(1);
      const band = eclipseGeoJson(path, [], rings).features.find((f) => f.properties.kind === 'band');
      const ring = (band.geometry.coordinates as number[][][][])[0][0];
      for (const { longitude, latitude } of path.central) expect(holds(ring, longitude, latitude)).toBe(true);
      // The band is where the local circumstances give the central phase with the Sun up.
      for (let latitude = -80; latitude <= 80; latitude += 4) {
        for (let longitude = -180; longitude < 180; longitude += 8) {
          const local = localCircumstances(eclipse, { latitude, longitude });
          if (local.max && Math.abs(local.max.sun.elevation) < 2) continue;
          const seen = (local.kind === 'total' || local.kind === 'annular') && local.max.sunUp;
          if (seen) expect(holds(ring, longitude, latitude), `${latitude} ${longitude}`).toBe(true);
          if (local.kind === 'partial')
            expect(holds(ring, longitude, latitude), `${latitude} ${longitude}`).toBe(false);
        }
      }
    }
  }, 20_000);
});

describe('eclipse layers', () => {
  const night = nightGeoJson(Date.parse('2027-08-02T10:00:00Z'));
  const eclipse = geoJson(2027, 8);
  const styles = [
    mapStyle({ dark: false, language: 'it', hasTiles: true, night, eclipse, projection: 'globe' }),
    offlineMapStyle({
      dark: true,
      language: 'it',
      night,
      version: 'v',
      rivers: 'blob:rivers',
      eclipse,
      projection: 'globe',
    }),
  ];

  it('draws the zones below the band and the central line', () => {
    for (const style of styles) {
      const ids = style.layers.map((layer) => layer.id).filter((id) => id.startsWith('eclipse'));
      expect(ids.slice(0, 4)).toEqual(['eclipse-zone', 'eclipse-contour', 'eclipse-contour-label', 'eclipse-band']);
    }
  });

  it('labels the lines with the fonts of each style', () => {
    const fonts = styles.map((style) => {
      const layer = style.layers.find((l) => l.id === 'eclipse-contour-label');
      return layer.type === 'symbol' && layer.layout['text-font'];
    });
    expect(fonts).toEqual([['Noto Sans Regular'], ['Manrope']]);
  });
});
