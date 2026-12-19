import { describe, expect, it } from 'vitest';

import type { Location } from '../../src/app/types';
import { dayDetails } from '../../src/wheel/dayDetails';

const place = (name: string, latitude: number, longitude: number, timezone: string): Location => ({
  name,
  latitude,
  longitude,
  timezone,
  source: 'city',
});
const milan = place('Milan', 45.46, 9.19, 'Europe/Rome');
const tromso = place('Tromsø', 69.65, 18.96, 'Europe/Oslo');
const longyearbyen = place('Longyearbyen', 78.22, 15.65, 'Arctic/Longyearbyen');
const sydney = place('Sydney', -33.87, 151.2, 'Australia/Sydney');

describe('dayDetails', () => {
  it('tiles the solar day with chronological stretches, for both partitions', () => {
    const details = dayDetails(milan, { year: 2026, month: 3, day: 10 }, true);
    const { previousSolarMidnight, solarMidnight } = details.daily;
    for (const timeline of [details.light, details.twilight]) {
      const { segments } = timeline;
      expect(segments[0].start).toBe(previousSolarMidnight);
      expect(segments[segments.length - 1].end).toBe(solarMidnight);
      segments.slice(1).forEach((segment, i) => expect(segment.start).toBe(segments[i].end));
      const total = timeline.bands.reduce((sum, band) => sum + band.seconds, 0);
      expect(total).toBeCloseTo((solarMidnight - previousSolarMidnight) / 1000, 3);
    }
    expect(details.light.segments.map((s) => s.band)).toEqual([
      'night',
      'astronomicalTwilight',
      'nauticalTwilight',
      'blueHour',
      'goldenHour',
      'day',
      'goldenHour',
      'blueHour',
      'nauticalTwilight',
      'astronomicalTwilight',
      'night',
    ]);
    // The "day" band of the twilights is the daylight of the engine.
    expect(details.twilight.bands.find((b) => b.band === 'day').seconds).toBeCloseTo(details.daily.dayLengthSeconds, 0);
    expect(details.nightSeconds).toBeCloseTo(
      (solarMidnight - previousSolarMidnight) / 1000 - details.daily.dayLengthSeconds,
    );
    expect(details.kind).toBe('normal');
    expect(details.dayChangeSeconds).toBeGreaterThan(0);
  });

  it('tells whether the days get longer, also in the southern hemisphere', () => {
    const south = dayDetails(sydney, { year: 2026, month: 9, day: 15 }, true);
    expect(south.dayChangeSeconds).toBeGreaterThan(0);
    expect(dayDetails(milan, { year: 2026, month: 9, day: 15 }, true).dayChangeSeconds).toBeLessThan(0);
  });

  it('keeps the stretches that touch the edge of the day in the midnight sun', () => {
    const details = dayDetails(tromso, { year: 2026, month: 6, day: 21 }, true);
    expect(details.kind).toBe('polarDay');
    expect(details.sunriseAzimuth).toBeNull();
    expect(details.light.segments.map((s) => s.band)).toEqual(['goldenHour', 'day', 'goldenHour']);
    expect(details.light.segments[0].fromEdge).toBe(true);
    expect(details.light.segments[2].toEdge).toBe(true);
    const night = details.light.bands[0];
    expect(night.seconds).toBe(0);
    expect(night.missing).toEqual({ kind: 'below', value: -18 });
    expect(dayDetails(longyearbyen, { year: 2026, month: 6, day: 21 }, true).light.segments).toMatchObject([
      { band: 'day', fromEdge: true, toEdge: true, part: 'whole' },
    ]);
  });

  it('has the Sun only near the horizon in the polar night', () => {
    const details = dayDetails(tromso, { year: 2026, month: 12, day: 21 }, true);
    expect(details.kind).toBe('polarNight');
    expect(details.light.bands.find((b) => b.band === 'day').missing).toEqual({ kind: 'above', value: 6 });
    expect(details.twilight.bands.find((b) => b.band === 'civil').seconds).toBeGreaterThan(0);
    expect(details.daily.dayLengthSeconds).toBe(0);
  });
});
