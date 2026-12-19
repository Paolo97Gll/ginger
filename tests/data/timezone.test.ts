import { beforeAll, describe, expect, it } from 'vitest';

import { createCityIndex } from '../../src/data/cities/cities';
import assetUri from '../../src/data/cities/cities.bin?inline';
import { timezoneAt } from '../../src/data/timezone';

describe('timezoneAt', () => {
  it.each([
    ['Milan', 45.4642, 9.19, 'Europe/Rome'],
    ['Rome', 41.9028, 12.4964, 'Europe/Rome'],
    ['Sydney', -33.8688, 151.2093, 'Australia/Sydney'],
    ['Lord Howe Island', -31.55, 159.08, 'Australia/Lord_Howe'],
    ['Kathmandu', 27.7172, 85.324, 'Asia/Kathmandu'],
    ['Kolkata', 22.5726, 88.3639, 'Asia/Kolkata'],
    ['Chatham Islands', -43.95, -176.55, 'Pacific/Chatham'],
    ['Apia', -13.833, -171.76, 'Pacific/Apia'],
    ['Kiritimati', 1.87, -157.4, 'Pacific/Kiritimati'],
    ['Honolulu', 21.3069, -157.8583, 'Pacific/Honolulu'],
    ['Phoenix', 33.4484, -112.074, 'America/Phoenix'],
    ['Tromsø', 69.6492, 18.9553, 'Europe/Oslo'],
    ['Longyearbyen', 78.2232, 15.6267, 'Arctic/Longyearbyen'],
    ['McMurdo', -77.85, 166.67, 'Antarctica/McMurdo'],
    ['South Pole', -90, 0, 'Antarctica/McMurdo'],
    ['Troll station', -72.0114, 2.5349, 'Antarctica/Troll'],
    ['Reykjavik', 64.1466, -21.9426, 'Atlantic/Reykjavik'],
    ['Buenos Aires', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
    ['Anadyr', 64.7, 177.5, 'Asia/Anadyr'],
  ])('%s', (_label, lat, lon, zone) => {
    expect(timezoneAt(lat, lon)).toBe(zone);
  });

  it('falls back to fixed-offset zones over the open ocean', () => {
    expect(timezoneAt(0, -30)).toBe('Etc/GMT+2');
    expect(timezoneAt(0, -140)).toBe('Etc/GMT+9');
    expect(timezoneAt(-40, 100)).toBe('Etc/GMT-7');
    expect(timezoneAt(30, -40)).toBe('Etc/GMT+3');
  });

  it('treats longitude 180 and -180 as the same meridian', () => {
    expect(timezoneAt(0, 180)).toBe(timezoneAt(0, -180));
    expect(timezoneAt(-17, 180)).toBe(timezoneAt(-17, -180));
    expect(timezoneAt(0, 540)).toBe(timezoneAt(0, 180));
    expect(timezoneAt(45.46, 9.19 + 360)).toBe('Europe/Rome');
    expect(timezoneAt(45.46, 9.19 - 720)).toBe('Europe/Rome');
  });

  it('answers at both poles and clamps out-of-range latitudes', () => {
    expect(timezoneAt(90, 0)).toMatch(/^(Etc\/GMT|Arctic\/|Europe\/)/);
    expect(timezoneAt(90, 123)).toMatch(/^[A-Z][A-Za-z_/+-]+$/);
    expect(timezoneAt(-90, 123)).toMatch(/^[A-Z][A-Za-z_/+-]+$/);
    expect(timezoneAt(95, 0)).toBe(timezoneAt(90, 0));
    expect(timezoneAt(-120, 10)).toBe(timezoneAt(-90, 10));
  });

  it('rejects non-finite input', () => {
    expect(() => timezoneAt(Number.NaN, 0)).toThrow(RangeError);
    expect(() => timezoneAt(0, Number.NaN)).toThrow(RangeError);
    expect(() => timezoneAt(Infinity, 0)).toThrow(RangeError);
  });

  it('returns identifiers the runtime understands', () => {
    for (const [lat, lon] of [
      [10, 10],
      [-60, -100],
      [80, 170],
      [0, 0],
      [-33, 151],
    ]) {
      expect(() => new Intl.DateTimeFormat('en', { timeZone: timezoneAt(lat, lon) })).not.toThrow();
    }
  });
});

describe('consistency with the cities dataset', () => {
  const INSTANTS = [Date.UTC(2026, 0, 15), Date.UTC(2026, 3, 15), Date.UTC(2026, 6, 15), Date.UTC(2026, 9, 15)];
  let index: ReturnType<typeof createCityIndex>;

  /** UTC offset label of a zone at an instant. */
  function offset(zone: string, instant: number): string {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(
      instant,
    );
    return parts.find((part) => part.type === 'timeZoneName').value;
  }

  beforeAll(async () => {
    index = createCityIndex(await (await fetch(assetUri)).arrayBuffer());
  });

  it('agrees with GeoNames for at least 99% of the cities (same UTC offsets all year)', () => {
    let exact = 0;
    let equivalent = 0;
    const different: string[] = [];
    for (let i = 0; i < index.count; i++) {
      const lat = index.lats[i] / index.coordScale;
      const lon = index.lons[i] / index.coordScale;
      const expected = index.timezones[index.timezoneIndexes[i]];
      const actual = timezoneAt(lat, lon);
      if (actual === expected) exact++;
      else if (INSTANTS.every((instant) => offset(actual, instant) === offset(expected, instant))) equivalent++;
      else different.push(`${index.names[i]}: ${actual} instead of ${expected}`);
    }
    console.log(
      `timezone cross-check: ${exact} exact, ${equivalent} same offsets, ${different.length} different of ${index.count}`,
    );
    // The dataset is simplified near borders and GeoNames itself is inconsistent in Xinjiang (Shanghai or Urumqi).
    expect(different.length / index.count).toBeLessThan(0.01);
  });
});
