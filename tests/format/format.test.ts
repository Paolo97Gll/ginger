import { describe, expect, it } from 'vitest';

import { localDateOf } from '../../src/engine';
import {
  azimuthFor,
  compassLabel,
  formatAccuracy,
  formatAzimuth,
  formatClock,
  formatCountdown,
  formatDateLabel,
  formatDayOffset,
  formatPlaceDetail,
  formatPlaceLine,
  formatPlaceTitle,
  formatRelative,
  formatSignedDegrees,
  formatTime,
} from '../../src/format';
import { translate } from '../../src/i18n';
import type { TranslationKey } from '../../src/i18n/en';

const en = (key: TranslationKey) => translate('en', key);
const it_ = (key: TranslationKey) => translate('it', key);

describe('formatTime', () => {
  it('uses the time zone and a 24 h clock', () => {
    expect(formatTime(Date.UTC(2026, 11, 18, 12, 0), 'Europe/Rome')).toBe('13:00');
    expect(formatTime(Date.UTC(2026, 11, 18, 23, 5), 'Europe/Rome')).toBe('00:05');
    expect(formatTime(Date.UTC(2026, 11, 18, 23, 5, 9), 'Europe/Rome', true)).toBe('00:05:09');
  });

  it('follows the clock change on a DST day', () => {
    // Clocks jump from 02:00 to 03:00 local at 01:00 UTC on 2026-03-29.
    expect(formatTime(Date.UTC(2026, 2, 29, 0, 59), 'Europe/Rome')).toBe('01:59');
    expect(formatTime(Date.UTC(2026, 2, 29, 1, 0), 'Europe/Rome')).toBe('03:00');
  });
});

describe('formatDayOffset', () => {
  const zone = 'Europe/Rome';
  const date = { year: 2026, month: 12, day: 18 };

  it('is empty on the same day and signed otherwise', () => {
    expect(formatDayOffset(Date.UTC(2026, 11, 18, 12), date, zone, en)).toBe('');
    expect(formatDayOffset(Date.UTC(2026, 11, 18, 23, 7), date, zone, en)).toBe('+1 d');
    expect(formatDayOffset(Date.UTC(2026, 11, 17, 22, 30), date, zone, en)).toBe('\u22121 d');
    expect(formatDayOffset(Date.UTC(2026, 11, 18, 23, 7), date, zone, it_)).toBe('+1 g');
  });

  it('is consistent with the local date of the instant', () => {
    const instant = Date.UTC(2026, 11, 18, 23, 7);
    expect(localDateOf(instant, zone).day).toBe(19);
  });
});

describe('countdown and relative time', () => {
  it('formats H:MM:SS rounding up, never negative', () => {
    expect(formatCountdown(3_349_400)).toBe('0:55:50');
    expect(formatCountdown(8_000_000)).toBe('2:13:20');
    expect(formatCountdown(-5)).toBe('0:00:00');
  });

  it('formats a clock time', () => {
    expect(formatClock(57_592)).toBe('15:59:52');
    expect(formatClock(86_399.9)).toBe('23:59:59');
  });

  it('formats short relative times', () => {
    expect(formatRelative(43 * 60_000 + 20_000, en)).toBe('in 43 min');
    expect(formatRelative((2 * 60 + 5) * 60_000, en)).toBe('in 2 h 5 min');
    expect(formatRelative(120 * 60_000, en)).toBe('in 2 h');
    expect(formatRelative(10_000, en)).toBe('in 1 min');
    expect(formatRelative(43 * 60_000, it_)).toBe('tra 43 min');
  });
});

describe('degrees and compass', () => {
  it('signs degrees with a real minus and never shows -0.0', () => {
    expect(formatSignedDegrees(2.34)).toBe('+2.3°');
    expect(formatSignedDegrees(-66.64)).toBe('\u221266.6°');
    expect(formatSignedDegrees(-0.04)).toBe('0.0°');
  });

  it('wraps azimuths', () => {
    expect(formatAzimuth(233.2)).toBe('233°');
    expect(formatAzimuth(359.6)).toBe('0°');
    expect(formatAzimuth(-10)).toBe('350°');
  });

  it('labels the compass in English and Italian', () => {
    expect(compassLabel(233, 'en')).toBe('SW');
    expect(compassLabel(233, 'it')).toBe('SO');
    expect(compassLabel(123, 'en')).toBe('ESE');
    expect(compassLabel(350, 'en')).toBe('N');
    expect(compassLabel(292, 'it')).toBe('ONO');
  });

  it('converts true azimuth to magnetic with an east-positive declination', () => {
    expect(azimuthFor(10, 3)).toBeCloseTo(7);
    expect(azimuthFor(2, 5)).toBeCloseTo(357);
    expect(azimuthFor(100, undefined)).toBe(100);
  });
});

describe('dates and names', () => {
  it('formats the date label in both languages', () => {
    expect(formatDateLabel({ year: 2026, month: 12, day: 18 }, 'en')).toBe('Fri 18 Dec');
    expect(formatDateLabel({ year: 2026, month: 12, day: 18 }, 'it')).toBe('ven 18 dic');
    expect(formatDateLabel({ year: 2027, month: 12, day: 18 }, 'en', true)).toBe('Sat 18 Dec 2027');
    expect(formatDateLabel({ year: 2027, month: 12, day: 18 }, 'it', true)).toBe('sab 18 dic 2027');
    expect(formatDateLabel({ year: 2027, month: 12, day: 18 }, 'en', true, false)).toBe('18 Dec 2027');
    expect(formatDateLabel({ year: 2027, month: 12, day: 18 }, 'it', true, false)).toBe('18 dic 2027');
  });

  it('titles a GPS place "Current location" and keeps the nearest city as a detail', () => {
    const city = { name: 'Milan', nameIt: 'Milano', source: 'city' as const };
    const gps = { name: 'Milan', nameIt: 'Milano', latitude: 45.7, longitude: 8.89, source: 'gps' as const };
    expect(formatPlaceTitle(city, 'en', en)).toBe('Milan');
    expect(formatPlaceTitle(city, 'it', it_)).toBe('Milano');
    expect(formatPlaceDetail(city, 'en', en)).toBeNull();
    expect(formatPlaceTitle(gps, 'en', en)).toBe('Current location');
    expect(formatPlaceTitle(gps, 'it', it_)).toBe('Posizione attuale');
    expect(formatPlaceDetail(gps, 'en', en)).toBe('Near Milan');
    expect(formatPlaceDetail(gps, 'it', it_)).toBe('Vicino a Milano');
    expect(formatPlaceLine(city, 'it', it_)).toBe('Milano');
    expect(formatPlaceLine(gps, 'en', en)).toBe('Current location, near Milan');
    expect(formatPlaceLine(gps, 'it', it_)).toBe('Posizione attuale, vicino a Milano');
  });

  it('shows rounded coordinates when no city is near the GPS place', () => {
    const far = { name: '', latitude: 45.7012, longitude: -8.8949, source: 'gps' as const };
    expect(formatPlaceDetail(far, 'en', en)).toBe('45.70° N, 8.89° W');
    expect(formatPlaceDetail({ ...far, latitude: -33.8688, longitude: 151.2 }, 'it', it_)).toBe('33,87° S, 151,20° E');
    expect(formatPlaceDetail(far, 'it', it_)).toBe('45,70° N, 8,89° O');
    expect(formatPlaceLine(far, 'en', en)).toBe('Current location, 45.70° N, 8.89° W');
  });
});

describe('unnamed custom places', () => {
  it('are titled "Near <city>" or by their coordinates', () => {
    const near = { name: 'Milan', nameIt: 'Milano', latitude: 45.7, longitude: 8.89, source: 'custom' as const };
    expect(formatPlaceTitle(near, 'en', en)).toBe('Near Milan');
    expect(formatPlaceTitle(near, 'it', it_)).toBe('Vicino a Milano');
    expect(formatPlaceDetail(near, 'en', en)).toBeNull();
    expect(formatPlaceTitle({ ...near, name: '', nameIt: undefined }, 'en', en)).toBe('45.70° N, 8.89° E');
  });
});

describe('formatAccuracy', () => {
  it('rounds to whole metres and switches to kilometres from 1000 m', () => {
    expect(formatAccuracy(14.6, 'en', en)).toBe('Accuracy ±15 m');
    expect(formatAccuracy(14.6, 'it', it_)).toBe('Precisione ±15 m');
    expect(formatAccuracy(1530, 'en', en)).toBe('Accuracy ±1.5 km');
    expect(formatAccuracy(1530, 'it', it_)).toBe('Precisione ±1,5 km');
  });
});

describe('compass and azimuth', () => {
  it('labels the 16 compass points in both languages', () => {
    const points = [0, 22.5, 90, 180, 202.5, 225, 247.5, 270, 292.5, 315, 337.5, 359];
    expect(points.map((a) => compassLabel(a, 'en')).join(' ')).toBe('N NNE E S SSW SW WSW W WNW NW NNW N');
    expect(points.map((a) => compassLabel(a, 'it')).join(' ')).toBe('N NNE E S SSO SO OSO O ONO NO NNO N');
  });

  it('applies the declination (east positive) and wraps', () => {
    expect(azimuthFor(100, 5)).toBe(95);
    expect(azimuthFor(100, undefined)).toBe(100);
    expect(azimuthFor(2, 5)).toBe(357);
    expect(azimuthFor(358, -5)).toBe(3);
  });
});

describe('long countdowns', () => {
  it('does not wrap the hours', () => {
    expect(formatCountdown(100 * 3_600_000)).toBe('100:00:00');
    expect(formatCountdown(59_000)).toBe('0:00:59');
  });
});
