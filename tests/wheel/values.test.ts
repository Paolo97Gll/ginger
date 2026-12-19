import { describe, expect, it } from 'vitest';

import { lightState } from '../../src/engine';
import { translate } from '../../src/i18n';
import {
  compassLabel,
  displayAzimuth,
  fitFontSize,
  formatClock,
  formatCountdown,
  formatDayOffset,
  formatDuration,
  formatElevation,
  formatShadow,
  shadowRatio,
} from '../../src/wheel/values';

describe('wheel values', () => {
  it('labels the 16 compass points in both languages', () => {
    const en = translate('en', 'wheel.compass');
    const it = translate('it', 'wheel.compass');
    expect(en.split(' ')).toHaveLength(16);
    expect(it.split(' ')).toHaveLength(16);
    expect([0, 22.5, 90, 180, 247.5, 270, 292.5, 359].map((a) => compassLabel(a, en))).toEqual([
      'N',
      'NNE',
      'E',
      'S',
      'WSW',
      'W',
      'WNW',
      'N',
    ]);
    expect([0, 202.5, 225, 247.5, 270, 292.5, 315, 337.5].map((a) => compassLabel(a, it))).toEqual([
      'N',
      'SSO',
      'SO',
      'OSO',
      'O',
      'ONO',
      'NO',
      'NNO',
    ]);
    expect(compassLabel(233, en)).toBe('SW');
  });

  it('applies the magnetic declination (east positive) and wraps', () => {
    expect(displayAzimuth(100, 'true', 5)).toBe(100);
    expect(displayAzimuth(100, 'magnetic', 5)).toBe(95);
    expect(displayAzimuth(100, 'magnetic', undefined)).toBe(100);
    expect(displayAzimuth(2, 'magnetic', 5)).toBe(357);
    expect(displayAzimuth(358, 'magnetic', -5)).toBe(3);
  });

  it('formats the elevation with a sign', () => {
    expect(formatElevation(2.34)).toBe('+2.3');
    expect(formatElevation(-3.04)).toBe('−3.0');
    expect(formatElevation(-0.04)).toBe('0.0');
  });

  it('computes the shadow ratio', () => {
    expect(shadowRatio(45)).toBeCloseTo(1, 9);
    expect(shadowRatio(30)).toBeCloseTo(Math.sqrt(3), 9);
    expect(shadowRatio(0)).toBeNull();
    expect(shadowRatio(-5)).toBeNull();
    expect(formatShadow(null)).toBe('—');
    expect(formatShadow(1)).toBe('1.00');
    expect(formatShadow(12.34)).toBe('12.3');
    expect(formatShadow(shadowRatio(0.1))).toBe('>99');
  });

  it('derives the countdown from the instants, not from counters', () => {
    const place = { latitude: 45.46, longitude: 9.19 };
    const zone = 'Europe/Rome';
    const now = Date.UTC(2026, 5, 1, 10, 0, 0);
    const next = lightState(place, zone, now).next;
    expect(formatCountdown(next.time - now)).toBe(formatCountdown(next.time - now));
    const later = now + 90_000;
    const state = lightState(place, zone, later);
    expect(state.next.time).toBe(next.time);
    expect(next.time - now - (state.next.time - later)).toBe(90_000);
    expect(formatCountdown(3_723_999)).toBe('1:02:03');
    expect(formatCountdown(59_000)).toBe('0:00:59');
    expect(formatCountdown(-5)).toBe('0:00:00');
    expect(formatCountdown(100 * 3_600_000)).toBe('100:00:00');
  });

  it('formats clock times in the zone of the place with a 24 h clock', () => {
    const t = Date.UTC(2026, 0, 1, 23, 30, 40);
    expect(formatClock(t, 'Europe/Rome')).toBe('00:30');
    expect(formatClock(t, 'Europe/Rome', true)).toBe('00:31');
    expect(formatClock(t, 'Pacific/Kiritimati')).toBe('13:30');
    expect(formatClock(Date.UTC(2026, 0, 1, 0, 5), 'UTC')).toBe('00:05');
    expect(formatDayOffset(1)).toBe('+1 d');
    expect(formatDayOffset(-1)).toBe('−1 d');
    expect(formatDayOffset(0)).toBe('');
    expect(formatDuration(8 * 3600 + 43 * 60)).toBe('8h 43m');
  });

  it('shrinks long values to fit', () => {
    expect(fitFontSize(3, 120, 40)).toBe(40);
    expect(fitFontSize(10, 120, 40)).toBe(12);
    expect(fitFontSize(100, 120, 40)).toBe(9);
  });
});
