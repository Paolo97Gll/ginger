import { describe, expect, it } from 'vitest';

import {
  apparentSolarTime,
  dailyEvents,
  DailyEventsCache,
  decimalYear,
  deltaT,
  equationOfTime,
  type Place,
  refraction,
  seasons,
  solarYear,
  sunPosition,
  YEAR_STATE,
} from '../../src/engine';
import { seasonsData } from './fixtures';

describe('delta T', () => {
  it('matches the Espenak-Meeus values', () => {
    expect(deltaT(2000).seconds).toBeCloseTo(63.8, 0);
    expect(deltaT(2020).seconds).toBeCloseTo(71.6, 0);
    expect(deltaT(1900).seconds).toBeCloseTo(-2.8, 0);
    expect(deltaT(1950).seconds).toBeCloseTo(29.1, 0);
    expect(deltaT(2100).seconds).toBeCloseTo(202, -1);
  });

  it('flags the extrapolation after 2100', () => {
    expect(deltaT(2026).uncertain).toBe(false);
    expect(deltaT(2100).uncertain).toBe(false);
    expect(deltaT(2100.01).uncertain).toBe(true);
    expect(deltaT(2200).uncertain).toBe(true);
  });

  it('is continuous across the pieces of the polynomial', () => {
    for (const year of [-500, 500, 1600, 1700, 1800, 1860, 1900, 1920, 1941, 1961, 1986, 2005, 2050, 2150]) {
      expect(Math.abs(deltaT(year - 1e-6).seconds - deltaT(year + 1e-6).seconds), String(year)).toBeLessThan(1.5);
    }
  });

  it('converts epochs to decimal years', () => {
    expect(decimalYear(Date.UTC(2000, 0, 1, 12))).toBeCloseTo(2000, 6);
    expect(decimalYear(Date.UTC(2026, 6, 2))).toBeCloseTo(2026.5, 2);
  });
});

describe('seasons', () => {
  it('matches Skyfield within the Delta T forecast error, 2000-2030', () => {
    let worst = 0;
    for (const [year, expected] of Object.entries(seasonsData.years)) {
      const s = seasons(Number(year));
      const found = [s.marchEquinox, s.juneSolstice, s.septemberEquinox, s.decemberSolstice];
      found.forEach((time, i) => {
        worst = Math.max(worst, Math.abs(time - expected[i]) / 1000);
      });
    }
    // Measured: 13 s, all of it the 2030 Delta T forecast (the engine and Skyfield use different ones).
    expect(worst).toBeLessThan(20);
  });

  it('matches the published USNO times (to the minute), 2025-2028', () => {
    const published: [number, [number, number, number, number, number][]][] = [
      [
        2025,
        [
          [3, 20, 9, 1],
          [6, 21, 2, 42],
          [9, 22, 18, 19],
          [12, 21, 15, 3],
        ].map(([m, d, h, mi]) => [m, d, h, mi, 0]),
      ],
      [
        2026,
        [
          [3, 20, 14, 46],
          [6, 21, 8, 24],
          [9, 23, 0, 5],
          [12, 21, 20, 50],
        ].map(([m, d, h, mi]) => [m, d, h, mi, 0]),
      ],
      [
        2027,
        [
          [3, 20, 20, 25],
          [6, 21, 14, 11],
          [9, 23, 6, 2],
          [12, 22, 2, 42],
        ].map(([m, d, h, mi]) => [m, d, h, mi, 0]),
      ],
      [
        2028,
        [
          [3, 20, 2, 17],
          [6, 20, 20, 2],
          [9, 22, 11, 45],
          [12, 21, 8, 20],
        ].map(([m, d, h, mi]) => [m, d, h, mi, 0]),
      ],
    ];
    for (const [year, list] of published) {
      const s = seasons(year);
      const found = [s.marchEquinox, s.juneSolstice, s.septemberEquinox, s.decemberSolstice];
      list.forEach(([m, d, h, mi], i) => {
        expect(Math.abs(found[i] - Date.UTC(year, m - 1, d, h, mi)), `${year} #${i}`).toBeLessThanOrEqual(60_000);
      });
    }
  });

  it('orders the four instants', () => {
    const s = seasons(2026);
    expect(s.marchEquinox).toBeLessThan(s.juneSolstice);
    expect(s.juneSolstice).toBeLessThan(s.septemberEquinox);
    expect(s.septemberEquinox).toBeLessThan(s.decemberSolstice);
  });
});

describe('equation of time and apparent solar time', () => {
  it('has the known extremes', () => {
    expect(equationOfTime(Date.UTC(2024, 1, 11, 12))).toBeCloseTo(-14.2, 0);
    expect(equationOfTime(Date.UTC(2024, 10, 3, 12))).toBeCloseTo(16.4, 0);
    expect(Math.abs(equationOfTime(Date.UTC(2024, 3, 15, 12)))).toBeLessThan(0.5);
  });

  it('shows 12:00 at the transit', () => {
    const greenwich: Place = { latitude: 51.4779, longitude: 0 };
    const noon = dailyEvents(greenwich, { year: 2024, month: 2, day: 11 }, 'UTC').solarNoon;
    // 12:00 - EoT = 12:14:14 UTC.
    expect(Math.abs(noon - Date.UTC(2024, 1, 11, 12, 14, 14))).toBeLessThan(20_000);
    expect(Math.abs(apparentSolarTime(noon, 0).secondsOfDay - 43200)).toBeLessThan(1);
    const time = apparentSolarTime(Date.UTC(2024, 1, 11, 12), 0);
    expect(time.secondsOfDay).toBeCloseTo(43200 - 14.2 * 60, -2);
    expect(time.equationOfTime).toBeCloseTo(equationOfTime(Date.UTC(2024, 1, 11, 12)), 6);
    // 15 degrees east is one hour ahead.
    expect(apparentSolarTime(noon, 15).secondsOfDay).toBeCloseTo(43200 + 3600, -1);
  });

  it('wraps around midnight', () => {
    const t = apparentSolarTime(Date.UTC(2026, 5, 21, 23, 59), 179);
    expect(t.secondsOfDay).toBeGreaterThanOrEqual(0);
    expect(t.secondsOfDay).toBeLessThan(86400);
  });
});

describe('sun position details', () => {
  it('has the solstice noon elevation and the aphelion distance', () => {
    const varese: Place = { latitude: 45.8206, longitude: 8.8251 };
    const noon = dailyEvents(varese, { year: 2024, month: 6, day: 20 }, 'UTC').solarNoon;
    expect(sunPosition(noon, varese).elevation).toBeCloseTo(90 - 45.8206 + 23.44, 1);
    const july = sunPosition(Date.UTC(2026, 6, 6), varese);
    const january = sunPosition(Date.UTC(2026, 0, 3), varese);
    expect(july.distance).toBeCloseTo(1.0167, 3);
    expect(january.distance).toBeCloseTo(0.9833, 3);
    expect(july.semiDiameter).toBeLessThan(january.semiDiameter);
  });

  it('adds standard refraction', () => {
    expect(refraction(0)).toBeCloseTo(0.48, 1);
    expect(refraction(45)).toBeCloseTo(0.0167, 3);
    expect(refraction(90)).toBe(0);
    expect(refraction(-10)).toBe(0);
    for (let h = -5; h < 90; h += 0.25) expect(Math.abs(refraction(h + 0.25) - refraction(h))).toBeLessThan(0.1);
  });
});

describe('daily events cache', () => {
  const place: Place = { latitude: 45.8206, longitude: 8.8251, elevation: 382 };
  const day = { year: 2026, month: 3, day: 1 };

  it('hits on repeated requests and misses on different keys', () => {
    const cache = new DailyEventsCache(8);
    const first = cache.get(place, day, 'Europe/Rome');
    expect(cache.get(place, day, 'Europe/Rome')).toBe(first);
    expect(cache.stats).toEqual({ hits: 1, misses: 1 });
    cache.get(place, { ...day, day: 2 }, 'Europe/Rome');
    cache.get(place, day, 'UTC');
    cache.get(place, day, 'Europe/Rome', { elevationCorrection: false });
    cache.get({ ...place, elevation: 900 }, day, 'Europe/Rome');
    expect(cache.stats).toEqual({ hits: 1, misses: 5 });
    expect(cache.size).toBe(5);
  });

  it('rounds the coordinates, so nearby requests share an entry and results never depend on the history', () => {
    const cache = new DailyEventsCache();
    const a = cache.get({ ...place, latitude: 45.82061 }, day, 'Europe/Rome');
    const b = cache.get({ ...place, latitude: 45.82059 }, day, 'Europe/Rome');
    expect(b).toBe(a);
    expect(cache.stats.hits).toBe(1);
    expect(a).toEqual(new DailyEventsCache().get({ ...place, latitude: 45.82059 }, day, 'Europe/Rome'));
  });

  it('evicts the least recently used day', () => {
    const cache = new DailyEventsCache(2);
    cache.get(place, day, 'UTC');
    cache.get(place, { ...day, day: 2 }, 'UTC');
    cache.get(place, day, 'UTC');
    cache.get(place, { ...day, day: 3 }, 'UTC');
    expect(cache.size).toBe(2);
    cache.get(place, day, 'UTC');
    expect(cache.stats.hits).toBe(2);
    cache.get(place, { ...day, day: 2 }, 'UTC');
    expect(cache.stats.misses).toBe(4);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.stats).toEqual({ hits: 0, misses: 0 });
  });
});

describe('solar year', () => {
  const place: Place = { latitude: 51.5074, longitude: -0.1278 };

  it('has one entry per local day, leap years included', () => {
    expect(solarYear(place, 2026, 'Europe/London').days).toBe(365);
    expect(solarYear(place, 2024, 'Europe/London').days).toBe(366);
    expect(solarYear(place, 2100, 'Europe/London').days).toBe(365);
    expect(solarYear(place, 2000, 'Europe/London').days).toBe(366);
  });

  it('agrees with the daily events and uses compact typed arrays', () => {
    const year = solarYear(place, 2026, 'Europe/London');
    expect(year.sunrise).toBeInstanceOf(Float64Array);
    expect(year.dayLength).toBeInstanceOf(Float32Array);
    expect(year.sunsetState).toBeInstanceOf(Uint8Array);
    for (const [month, day, index] of [
      [1, 1, 0],
      [3, 29, 87],
      [6, 21, 171],
      [10, 25, 297],
      [12, 31, 364],
    ]) {
      const daily = dailyEvents(place, { year: 2026, month, day }, 'Europe/London');
      expect(year.sunriseState[index]).toBe(YEAR_STATE.time);
      expect(Math.abs(year.sunrise[index] - (daily.events.sunrise as { time: number }).time)).toBeLessThan(100);
      expect(Math.abs(year.sunset[index] - (daily.events.sunset as { time: number }).time)).toBeLessThan(100);
      expect(Math.abs(year.noon[index] - daily.solarNoon)).toBeLessThan(10);
      expect(Math.abs(year.dayLength[index] - daily.dayLengthSeconds)).toBeLessThan(1);
      expect(Math.abs(year.solarDay[index] - (daily.solarMidnight - daily.previousSolarMidnight) / 1000)).toBeLessThan(
        1,
      );
    }
  });

  it('has the length of the solar day of every day, about 86400 s, as the night is derived from it', () => {
    for (const [zone, days] of [
      ['Europe/London', 365],
      ['Europe/London', 366],
    ] as const) {
      const year = solarYear(place, days === 365 ? 2026 : 2024, zone);
      expect(year.solarDay).toHaveLength(days);
      expect(year.solarDay).toBeInstanceOf(Float32Array);
      for (const seconds of year.solarDay) expect(Math.abs(seconds - 86400)).toBeLessThan(31);
    }
  });

  it('applies the elevation correction on request', () => {
    const high: Place = { ...place, elevation: 2000 };
    const on = solarYear(high, 2026, 'Europe/London');
    const off = solarYear(high, 2026, 'Europe/London', { elevationCorrection: false });
    expect(on.dayLength[100]).toBeGreaterThan(off.dayLength[100] + 600);
  });
});
