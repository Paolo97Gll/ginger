import { describe, expect, it } from 'vitest';

import {
  addDays,
  dayOffset,
  daysBetween,
  endOfLocalDate,
  isValidTimeZone,
  localDateOf,
  localToInstant,
  startOfLocalDate,
  utcOffsetMs,
} from '../../src/engine';
import { parseDate, timeZoneData } from './fixtures';

const HOUR = 3_600_000;

describe('time zone fixtures (Python zoneinfo)', () => {
  it('agrees on day boundaries and UTC offsets', () => {
    expect(timeZoneData.cases.length).toBeGreaterThan(30);
    for (const c of timeZoneData.cases) {
      const label = `${c.zone} ${c.date}`;
      expect(startOfLocalDate(parseDate(c.date), c.zone), label).toBe(c.start);
      expect(endOfLocalDate(parseDate(c.date), c.zone), label).toBe(c.end);
      c.probes.forEach((probe, i) => {
        expect(utcOffsetMs(probe, c.zone) / 1000, `${label} offset at ${probe}`).toBe(c.offsets[i]);
      });
    }
  });
});

describe('odd zones', () => {
  it('has 23 and 25 hour days on DST changes', () => {
    const length = (zone: string, y: number, m: number, d: number) =>
      (endOfLocalDate({ year: y, month: m, day: d }, zone) - startOfLocalDate({ year: y, month: m, day: d }, zone)) /
      HOUR;
    expect(length('Europe/Rome', 2026, 3, 29)).toBe(23);
    expect(length('Europe/Rome', 2026, 10, 25)).toBe(25);
    expect(length('America/New_York', 2026, 3, 8)).toBe(23);
    expect(length('America/New_York', 2026, 11, 1)).toBe(25);
    expect(length('Europe/Rome', 2026, 6, 21)).toBe(24);
  });

  it('skips 2011-12-30 in Samoa', () => {
    const zone = 'Pacific/Apia';
    const start = startOfLocalDate({ year: 2011, month: 12, day: 30 }, zone);
    expect(endOfLocalDate({ year: 2011, month: 12, day: 30 }, zone)).toBe(start);
    expect(utcOffsetMs(start - 1, zone)).toBe(-10 * HOUR);
    expect(utcOffsetMs(start, zone)).toBe(14 * HOUR);
    expect(localDateOf(start - 1, zone)).toEqual({ year: 2011, month: 12, day: 29 });
    expect(localDateOf(start, zone)).toEqual({ year: 2011, month: 12, day: 31 });
    expect(
      endOfLocalDate({ year: 2011, month: 12, day: 29 }, zone) -
        startOfLocalDate({ year: 2011, month: 12, day: 29 }, zone),
    ).toBe(24 * HOUR);
  });

  it('handles UTC+14, UTC+5:45 and 30 minute DST', () => {
    const june = Date.UTC(2026, 5, 21, 12);
    expect(utcOffsetMs(june, 'Pacific/Kiritimati')).toBe(14 * HOUR);
    expect(utcOffsetMs(june, 'Asia/Kathmandu')).toBe(5.75 * HOUR);
    expect(utcOffsetMs(june, 'Pacific/Chatham')).toBe(12.75 * HOUR);
    expect(utcOffsetMs(june, 'Australia/Lord_Howe')).toBe(10.5 * HOUR);
    expect(utcOffsetMs(Date.UTC(2026, 0, 15), 'Australia/Lord_Howe')).toBe(11 * HOUR);
    const length = (y: number, m: number, d: number) =>
      (endOfLocalDate({ year: y, month: m, day: d }, 'Australia/Lord_Howe') -
        startOfLocalDate({ year: y, month: m, day: d }, 'Australia/Lord_Howe')) /
      HOUR;
    expect(length(2026, 4, 5)).toBe(24.5);
    expect(length(2026, 10, 4)).toBe(23.5);
  });

  it('handles the two-hour DST of Troll', () => {
    expect(utcOffsetMs(Date.UTC(2026, 6, 1), 'Antarctica/Troll')).toBe(2 * HOUR);
    expect(utcOffsetMs(Date.UTC(2026, 0, 1), 'Antarctica/Troll')).toBe(0);
    const day = { year: 2026, month: 3, day: 29 };
    expect((endOfLocalDate(day, 'Antarctica/Troll') - startOfLocalDate(day, 'Antarctica/Troll')) / HOUR).toBe(22);
  });

  it('resolves ambiguous and missing local times', () => {
    const rome = 'Europe/Rome';
    // 02:30 on 2026-10-25 happens twice: first occurrence is still summer time (+2).
    expect(localToInstant({ year: 2026, month: 10, day: 25 }, 2, 30, 0, rome)).toBe(Date.UTC(2026, 9, 25, 0, 30));
    // 02:30 on 2026-03-29 does not exist: shifted forward by the gap (03:30 CEST).
    expect(localToInstant({ year: 2026, month: 3, day: 29 }, 2, 30, 0, rome)).toBe(Date.UTC(2026, 2, 29, 1, 30));
    expect(localToInstant({ year: 2026, month: 6, day: 21 }, 12, 0, 0, rome)).toBe(Date.UTC(2026, 5, 21, 10));
  });

  it('knows valid and invalid zones', () => {
    expect(isValidTimeZone('Europe/Rome')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('local date arithmetic', () => {
  it('adds days on the calendar, across months, leap days and century years', () => {
    expect(addDays({ year: 2024, month: 2, day: 28 }, 1)).toEqual({ year: 2024, month: 2, day: 29 });
    expect(addDays({ year: 2023, month: 2, day: 28 }, 1)).toEqual({ year: 2023, month: 3, day: 1 });
    expect(addDays({ year: 2100, month: 2, day: 28 }, 1)).toEqual({ year: 2100, month: 3, day: 1 });
    expect(addDays({ year: 2000, month: 2, day: 28 }, 1)).toEqual({ year: 2000, month: 2, day: 29 });
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
    expect(addDays({ year: 2026, month: 3, day: 1 }, -1)).toEqual({ year: 2026, month: 2, day: 28 });
    expect(daysBetween({ year: 2024, month: 1, day: 1 }, { year: 2025, month: 1, day: 1 })).toBe(366);
    expect(daysBetween({ year: 2100, month: 1, day: 1 }, { year: 2101, month: 1, day: 1 })).toBe(365);
  });

  it('adds days across a DST change without drifting', () => {
    let date = { year: 2026, month: 3, day: 27 };
    for (let i = 0; i < 4; i++) date = addDays(date, 1);
    expect(date).toEqual({ year: 2026, month: 3, day: 31 });
  });
});

describe('day offset', () => {
  const zone = 'Europe/Rome';
  const date = { year: 2026, month: 6, day: 21 };

  it('is 0 inside the local date, -1 before and +1 after', () => {
    const start = startOfLocalDate(date, zone);
    const end = endOfLocalDate(date, zone);
    expect(dayOffset(start, date, zone)).toBe(0);
    expect(dayOffset(end - 1, date, zone)).toBe(0);
    expect(dayOffset(start - 1, date, zone)).toBe(-1);
    expect(dayOffset(end, date, zone)).toBe(1);
    expect(dayOffset(end + 30 * HOUR, date, zone)).toBe(2);
  });

  it('uses the zone, not UTC', () => {
    const instant = Date.UTC(2026, 5, 21, 23, 30);
    expect(dayOffset(instant, date, 'Europe/Rome')).toBe(1);
    expect(dayOffset(instant, date, 'UTC')).toBe(0);
    expect(dayOffset(instant, date, 'America/New_York')).toBe(0);
  });
});
