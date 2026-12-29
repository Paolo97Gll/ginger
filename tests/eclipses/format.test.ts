import { describe, expect, it } from 'vitest';

import {
  farYears,
  formatContactDelta,
  formatDuration,
  formatEclipseDate,
  formatMagnitude,
  formatObscuration,
  formatSpan,
} from '../../src/eclipses/format';
import { en } from '../../src/i18n/en';
import { it as italian } from '../../src/i18n/it';

const t = (key: keyof typeof en) => en[key];

describe('eclipse formatting', () => {
  it('spells durations out', () => {
    expect(formatDuration(291)).toBe('4 min 51 s');
    expect(formatDuration(7925)).toBe('2 h 12 min 05 s');
    expect(formatDuration(37)).toBe('37 s');
  });

  it('keeps countdown spans to two units', () => {
    expect(formatSpan(3 * 86400 + 4 * 3600 + 5, t)).toBe('3 d 4 h');
    expect(formatSpan(2 * 3600 + 13 * 60 + 40, t)).toBe('2 h 13 min');
    expect(formatSpan(12 * 60 + 5, t)).toBe('12 min 05 s');
    expect(formatSpan(9, t)).toBe('9 s');
    expect(formatSpan(3 * 86400 + 4 * 3600, (key) => italian[key])).toBe('3 g 4 h');
  });

  it('says in the future, ago in the past, now around zero', () => {
    expect(formatContactDelta(2 * 3600_000 + 13 * 60_000, t)).toBe('in 2 h 13 min');
    expect(formatContactDelta(-5 * 60_000 - 3000, t)).toBe('5 min 03 s ago');
    // Far distances are told in whole years.
    expect(formatContactDelta(20159 * 86400_000, t)).toBe('in 55 years');
    expect(formatContactDelta(-800 * 86400_000, t)).toBe('2 years ago');
    expect(formatContactDelta(400 * 86400_000, t)).toBe('in 400 d 0 h');
    expect(farYears(730)).toBeNull();
    expect(farYears(731)).toBe(2);
    expect(formatContactDelta(400, t)).toBe('now');
  });

  it('formats date, magnitude and obscuration in the language', () => {
    expect(formatEclipseDate({ year: 2027, month: 8, day: 2 }, 'en')).toBe('Mon 2 Aug 2027');
    expect(formatEclipseDate({ year: 2027, month: 8, day: 2 }, 'it')).toBe('lun 2 ago 2027');
    const long = { weekday: 'long', month: 'long' } as const;
    expect(formatEclipseDate({ year: 2027, month: 8, day: 2 }, 'en', long)).toBe('Monday 2 August 2027');
    expect(formatEclipseDate({ year: 2028, month: 11, day: 22 }, 'it', long)).toBe('Mercoledì 22 novembre 2028');
    expect(formatMagnitude(1.0786, 'en')).toBe('1.079');
    expect(formatMagnitude(0.873, 'it')).toBe('0,873');
    expect(formatObscuration(0.8214, 'en')).toBe('82.1%');
  });
});
