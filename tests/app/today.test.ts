import { describe, expect, it } from 'vitest';

import { explorationInstant, lightLeftAt, lightLeftExpiry, magicLightOf, secondOfDayOf } from '../../src/app/today';
import type { Location } from '../../src/app/types';
import { localDateOf, startOfLocalDate } from '../../src/engine';

const place = (name: string, latitude: number, longitude: number, timezone: string): Location => ({
  name,
  latitude,
  longitude,
  timezone,
  source: 'city',
});
const milan = place('Milan', 45.4642, 9.19, 'Europe/Rome');
const tromso = place('Tromsø', 69.6496, 18.956, 'Europe/Oslo');
const reykjavik = place('Reykjavik', 64.1466, -21.9426, 'Atlantic/Reykjavik');
const longyearbyen = place('Longyearbyen', 78.2232, 15.6267, 'Arctic/Longyearbyen');
const options = { elevationCorrection: true };

describe('explorationInstant', () => {
  const zone = 'Europe/Rome';
  const at = (date: { year: number; month: number; day: number }, secondOfDay: number) =>
    explorationInstant({ date, secondOfDay, timeTouched: true }, zone);

  it('is the wall-clock time of the date in the zone', () => {
    expect(at({ year: 2026, month: 12, day: 20 }, 14 * 3600 + 30 * 60 + 15)).toBe(Date.UTC(2026, 11, 20, 13, 30, 15));
    // Across the summer time change the UTC instant moves but the wall clock does not.
    expect(at({ year: 2027, month: 7, day: 1 }, 14 * 3600 + 30 * 60)).toBe(Date.UTC(2027, 6, 1, 12, 30));
  });

  it('round-trips with secondOfDayOf', () => {
    const now = Date.UTC(2026, 11, 18, 14, 30, 15); // 15:30:15 in Rome
    expect(secondOfDayOf(now, zone)).toBe(15 * 3600 + 30 * 60 + 15);
    expect(at(localDateOf(now, zone), secondOfDayOf(now, zone))).toBe(now);
  });

  it('stays inside a day that is shorter than the clock time', () => {
    const date = { year: 2026, month: 3, day: 29 }; // 23 h day
    const result = at(date, 24 * 3600 - 1);
    expect(localDateOf(result, zone)).toEqual(date);
    expect(result).toBeGreaterThan(startOfLocalDate(date, zone));
  });
});

describe('lightLeftAt', () => {
  it('counts down to civil dusk during the day', () => {
    const now = Date.UTC(2026, 11, 18, 12, 0);
    const result = lightLeftAt(milan, now, options);
    expect(result.kind).toBe('dusk');
    if (result.kind === 'dusk') {
      expect(result.target - now).toBeGreaterThan(3 * 3_600_000);
      expect(result.target - now).toBeLessThan(6 * 3_600_000);
      expect(lightLeftExpiry(result, now)).toBe(result.target);
    }
  });

  it('counts down to civil dawn at night', () => {
    const now = Date.UTC(2026, 11, 18, 22, 0);
    const result = lightLeftAt(milan, now, options);
    expect(result.kind).toBe('dawn');
    if (result.kind === 'dawn') expect(result.target - now).toBeLessThan(12 * 3_600_000);
  });

  it('explains the midnight sun instead of counting down', () => {
    const result = lightLeftAt(tromso, Date.UTC(2026, 5, 21, 12, 0), options);
    expect(result.kind).toBe('midnightSun');
    if (result.kind === 'midnightSun') expect(result.until).not.toBeNull();
  });

  it('explains a white night', () => {
    // Solar midnight in Reykjavik at the solstice: the Sun is at about -2.4 degrees.
    expect(lightLeftAt(reykjavik, Date.UTC(2026, 5, 21, 1, 30), options).kind).toBe('whiteNight');
  });

  it('explains the polar night with the date the dawn comes back', () => {
    const now = Date.UTC(2026, 11, 18, 12, 0);
    const result = lightLeftAt(longyearbyen, now, options);
    expect(result.kind).toBe('polarNight');
    if (result.kind === 'polarNight') {
      expect(result.until).toBeGreaterThan(now + 36 * 3_600_000);
      expect(lightLeftExpiry(result, now)).toBeLessThanOrEqual(now + 60_000);
    }
  });

  it('keeps a countdown in a polar location with a normal day', () => {
    // Tromsø in December: the Sun reaches about -2.5 degrees, above civil dusk.
    expect(lightLeftAt(tromso, Date.UTC(2026, 11, 18, 11, 0), options).kind).toBe('dusk');
  });
});

describe('magicLightOf', () => {
  it('lists the golden and blue windows of a day, in order', () => {
    const day = magicLightOf(milan, { year: 2026, month: 12, day: 18 }, options);
    const windows = day.kind === 'windows' ? day.windows : [];
    expect(windows.map((w) => `${w.kind}-${w.period}`)).toEqual([
      'blue-morning',
      'golden-morning',
      'golden-evening',
      'blue-evening',
    ]);
  });

  it('explains a day without windows, with the date they come back', () => {
    const sun = magicLightOf(longyearbyen, { year: 2026, month: 6, day: 21 }, options);
    expect(sun).toMatchObject({ kind: 'midnightSun' });
    expect(sun.kind !== 'windows' && sun.until).toBeGreaterThan(Date.UTC(2026, 7, 1));
    expect(magicLightOf(longyearbyen, { year: 2026, month: 12, day: 21 }, options).kind).toBe('polarNight');
  });
});
