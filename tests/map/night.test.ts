import { describe, expect, it } from 'vitest';

import { sunPosition } from '../../src/engine';
import { type LngLat, NIGHT_THRESHOLDS, nightGeoJson, nightRing } from '../../src/map/night';

const instants = {
  marchEquinox: Date.parse('2027-03-20T20:25:00Z'),
  juneSolstice: Date.parse('2027-06-21T14:11:00Z'),
  septemberEquinox: Date.parse('2027-09-23T06:02:00Z'),
  decemberSolstice: Date.parse('2027-12-22T02:43:00Z'),
  // Noon UT puts the night on the antimeridian, midnight UT the day.
  winterNoon: Date.parse('2026-12-24T12:00:00Z'),
  summerMidnight: Date.parse('2027-07-15T00:00:00Z'),
};

/** Even-odd test in longitude/latitude, trying the copies of the point one turn away. */
function contains(ring: LngLat[], lon: number, lat: number): boolean {
  return [lon - 360, lon, lon + 360].some((x) => {
    let inside = false;
    for (let i = 1; i < ring.length; i++) {
      const [x1, y1] = ring[i - 1];
      const [x2, y2] = ring[i];
      if (y1 > lat !== y2 > lat && x < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
    }
    return inside;
  });
}

describe.each(Object.entries(instants))('night polygons at the %s', (_, time) => {
  it.each(NIGHT_THRESHOLDS)('cover exactly the points with the Sun below %s degrees', (threshold) => {
    const ring = nightRing(time, threshold);
    const wrong: string[] = [];
    let checked = 0;
    for (let lat = -88; lat <= 88; lat += 4) {
      for (let lon = -179; lon < 180; lon += 7) {
        const { elevation } = sunPosition(time, { latitude: lat, longitude: lon });
        // Too close to the boundary for straight edges between samples.
        if (Math.abs(elevation - threshold) < 0.5) continue;
        checked++;
        if (contains(ring, lon, lat) !== elevation < threshold) wrong.push(`${lat},${lon}: ${elevation}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(1500);
  });

  it('are closed rings without longitude jumps', () => {
    for (const feature of nightGeoJson(time).features) {
      const ring = feature.geometry.coordinates[0];
      expect(ring[ring.length - 1]).toEqual(ring[0]);
      for (let i = 1; i < ring.length; i++) {
        // Only the edge that runs along a pole spans the whole turn.
        if (Math.abs(ring[i][1]) === 90 && Math.abs(ring[i - 1][1]) === 90) continue;
        expect(Math.abs(ring[i][0] - ring[i - 1][0])).toBeLessThan(181);
      }
    }
  });
});
