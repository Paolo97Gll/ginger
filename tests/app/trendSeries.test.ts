import { describe, expect, it } from 'vitest';

import {
  aroundDegrees,
  buildTrend,
  dateOfIndex,
  dayIndexOf,
  DEGREE_STEPS,
  eventAzimuths,
  formatMinutes,
  hourDomain,
  hourTicks,
  linePath,
  MINUTE_STEPS,
  monthStarts,
  twilightPeriods,
  yearExtremes,
} from '../../src/app/trendSeries';
import { solarYear, sunPosition } from '../../src/engine';

const trendOf = (latitude: number, longitude: number, zone: string, year: number) =>
  buildTrend(solarYear({ latitude, longitude }, year, zone));

describe('buildTrend', () => {
  it('has a day per calendar day, 366 in a leap year', () => {
    expect(trendOf(45.46, 9.19, 'Europe/Rome', 2028).days).toHaveLength(366);
    expect(trendOf(45.46, 9.19, 'Europe/Rome', 2027).days).toHaveLength(365);
  });

  it('gives wall-clock hours, longer days in summer and the two daylight saving jumps of Milan', () => {
    const { days } = trendOf(45.46, 9.19, 'Europe/Rome', 2026);
    expect(days.some((d) => d.midnightSun || d.polarNight)).toBe(false);
    const june = days[dayIndexOf({ year: 2026, month: 6, day: 21 }, 2026)];
    const december = days[dayIndexOf({ year: 2026, month: 12, day: 21 }, 2026)];
    expect(june.length).toBeGreaterThan(15);
    expect(december.length).toBeLessThan(9);
    expect(june.sunrise).toBeGreaterThan(5);
    expect(june.sunrise).toBeLessThan(6);
    expect(june.sunset).toBeGreaterThan(21);
    const jumps = days.flatMap((d, i) => (d.jump ? [i] : []));
    expect(jumps).toEqual([
      dayIndexOf({ year: 2026, month: 3, day: 29 }, 2026),
      dayIndexOf({ year: 2026, month: 10, day: 25 }, 2026),
    ]);
    // The sunrise moves by about an hour across the change, not by the usual few minutes.
    expect(Math.abs(days[jumps[0]].sunrise - days[jumps[0] - 1].sunrise)).toBeGreaterThan(0.8);
  });

  it('flags midnight sun and polar night at Tromso, with gaps in the times but full lengths', () => {
    const { days } = trendOf(69.65, 18.96, 'Europe/Oslo', 2026);
    const sun = days.filter((d) => d.midnightSun);
    const night = days.filter((d) => d.polarNight);
    expect(sun.length).toBeGreaterThan(55);
    expect(sun.length).toBeLessThan(80);
    expect(night.length).toBeGreaterThan(40);
    expect(night.length).toBeLessThan(60);
    expect(days.some((d) => d.midnightSun && d.sunrise === null && d.sunset === null)).toBe(true);
    expect(days.some((d) => d.polarNight && d.sunrise === null && d.sunset === null)).toBe(true);
    // Day and night are always defined: 24 h and 0 with the midnight sun, 0 and 24 h in the polar night.
    for (const d of days) expect(d.length + d.night).toBeCloseTo(24, 1);
    expect(days.find((d) => d.midnightSun && d.sunrise === null && d.sunset === null)).toMatchObject({ night: 0 });
    expect(days.find((d) => d.polarNight && d.sunrise === null && d.sunset === null)).toMatchObject({ length: 0 });
  });

  it('reverses the seasons in the southern hemisphere, with jumps in October and April', () => {
    const { days } = trendOf(-33.87, 151.21, 'Australia/Sydney', 2026);
    expect(days[dayIndexOf({ year: 2026, month: 12, day: 21 }, 2026)].length).toBeGreaterThan(14);
    expect(days[dayIndexOf({ year: 2026, month: 6, day: 21 }, 2026)].length).toBeLessThan(10.5);
    expect(days.flatMap((d, i) => (d.jump ? [i] : []))).toEqual([
      dayIndexOf({ year: 2026, month: 4, day: 5 }, 2026),
      dayIndexOf({ year: 2026, month: 10, day: 4 }, 2026),
    ]);
  });
});

describe('day index', () => {
  it('maps dates to indices and back', () => {
    expect(dayIndexOf({ year: 2028, month: 1, day: 1 }, 2028)).toBe(0);
    expect(dayIndexOf({ year: 2028, month: 12, day: 31 }, 2028)).toBe(365);
    expect(dayIndexOf({ year: 2027, month: 12, day: 31 }, 2027)).toBe(364);
    expect(dayIndexOf({ year: 2027, month: 5, day: 1 }, 2028)).toBeNull();
    expect(dateOfIndex(2028, 59)).toEqual({ year: 2028, month: 2, day: 29 });
    expect(dateOfIndex(2027, 59)).toEqual({ year: 2027, month: 3, day: 1 });
    expect(monthStarts(2028)[2]).toBe(60);
    expect(monthStarts(2027)[2]).toBe(59);
  });
});

describe('axes and paths', () => {
  it('rounds the domain to whole hours and picks few ticks', () => {
    expect(hourDomain([4.2, null, 8.7])).toEqual([4, 9]);
    expect(hourDomain([null])).toEqual([0, 24]);
    expect(hourDomain([5, 5])).toEqual([5, 6]);
    expect(hourTicks([4, 9])).toEqual([4, 5, 6, 7, 8, 9]);
    expect(hourTicks([4, 22])).toEqual([6, 9, 12, 15, 18, 21]);
  });

  it('interrupts a line at gaps and steps at jumps', () => {
    const x = (i: number) => i * 10;
    const y = (v: number) => v;
    expect(linePath([1, 2, null, 4, 5], [false, false, false, false, false], x, y)).toBe(
      'M0.0 1.0L10.0 2.0M30.0 4.0L40.0 5.0',
    );
    expect(linePath([1, 2, 5], [false, false, true], x, y)).toBe('M0.0 1.0L10.0 2.0L20.0 2.0L20.0 5.0');
  });
});

describe('yearExtremes', () => {
  const elevationAt = (place: { latitude: number; longitude: number }) => (ms: number) =>
    sunPosition(ms, place).apparentElevation;
  const milan = { latitude: 45.46, longitude: 9.19 };
  const dateOf = (index: number, year = 2026) => dateOfIndex(year, index);

  it('finds the solstices at Milan, with the first day winning a tie', () => {
    const trend = buildTrend(solarYear(milan, 2026, 'Europe/Rome'));
    const e = yearExtremes(trend, elevationAt(milan));
    expect(e.longest.value).toBeGreaterThan(15.6);
    expect(e.longest.value).toBeLessThan(15.85);
    // One day each, not a period.
    for (const d of [e.longest, e.shortest, e.longestNight, e.shortestNight]) expect(d.periods).toHaveLength(1);
    expect(e.longest.periods[0].start).toBe(e.longest.periods[0].end);
    expect(dateOf(e.longest.periods[0].start)).toMatchObject({ month: 6 });
    expect(dateOf(e.shortest.periods[0].start)).toMatchObject({ month: 12 });
    expect(dateOf(e.longestNight.periods[0].start)).toMatchObject({ month: 12, day: 21 });
    expect(dateOf(e.shortestNight.periods[0].start)).toMatchObject({ month: 6, day: 21 });
    expect(dateOf(e.earliestSunrise.index)).toMatchObject({ month: 6 });
    expect(dateOf(e.latestSunset.index)).toMatchObject({ month: 6 });
    expect(dateOf(e.earliestSunset.index).month).toBeGreaterThanOrEqual(11);
    expect(e.earliestSunrise.ms).toBe(trend.days[e.earliestSunrise.index].sunriseMs);
    expect(e.highestSun.value).toBeGreaterThan(67);
    expect(e.highestSun.value).toBeLessThan(69);
    expect(e.lowestSun.value).toBeGreaterThan(20);
    expect(e.lowestSun.value).toBeLessThan(22);
    const flat = { ...trend, days: trend.days.map((d) => ({ ...d, length: 10 })) };
    expect(yearExtremes(flat, () => 0).longest.periods).toEqual([{ start: 0, end: 364 }]);
  });

  it('is reversed in the southern hemisphere', () => {
    const sydney = { latitude: -33.87, longitude: 151.21 };
    const e = yearExtremes(buildTrend(solarYear(sydney, 2026, 'Australia/Sydney')), elevationAt(sydney));
    expect(dateOf(e.longest.periods[0].start)).toMatchObject({ month: 12 });
    expect(dateOf(e.shortest.periods[0].start)).toMatchObject({ month: 6 });
    expect(dateOf(e.longestNight.periods[0].start)).toMatchObject({ month: 6 });
    expect(dateOf(e.shortestNight.periods[0].start)).toMatchObject({ month: 12 });
    expect(dateOf(e.highestSun.index).month).toBeGreaterThanOrEqual(12);
    expect(e.highestSun.value).toBeGreaterThan(78);
  });

  it('gives the plateaus of Tromso as periods of 24 h and 0 h, in order', () => {
    const tromso = { latitude: 69.65, longitude: 18.96 };
    const trend = buildTrend(solarYear(tromso, 2026, 'Europe/Oslo'));
    const e = yearExtremes(trend, elevationAt(tromso));
    expect(e.longest.value).toBe(24);
    expect(e.longest.periods).toHaveLength(1);
    const [sun] = e.longest.periods;
    expect(dateOf(sun.start)).toMatchObject({ month: 5 });
    expect(dateOf(sun.end)).toMatchObject({ month: 7 });
    expect(e.shortestNight).toEqual({ value: 0, periods: e.longest.periods });
    expect(e.shortest.value).toBe(0);
    expect(e.longestNight.value).toBe(24);
    expect(e.shortest.periods).toEqual(e.longestNight.periods);
    // The polar night straddles the new year.
    expect(e.shortest.periods).toHaveLength(2);
    expect(e.shortest.periods[0].start).toBe(0);
    expect(e.highestSun.value).toBeGreaterThan(43);
    // Sunrise and sunset only on the days that have them.
    expect(trend.days[e.earliestSunrise.index].sunriseMs).not.toBeNull();
  });

  it('gives two periods around the new year in the southern hemisphere, and values at the pole', () => {
    const south = { latitude: -69.65, longitude: 0 };
    const e = yearExtremes(buildTrend(solarYear(south, 2026, 'UTC')), elevationAt(south));
    expect(e.longest.value).toBe(24);
    expect(e.longest.periods).toHaveLength(2);
    expect(e.longest.periods[0].start).toBe(0);
    expect(e.longest.periods[1].end).toBe(364);
    const pole = { latitude: -89.9, longitude: 0 };
    const trend = buildTrend(solarYear(pole, 2026, 'UTC'));
    const p = yearExtremes(trend, elevationAt(pole));
    expect(p.longest.value).toBe(24);
    expect(p.shortest.value).toBe(0);
    expect(p.longest.periods.length + p.shortest.periods.length).toBeGreaterThanOrEqual(3);
    expect(p.highestSun.value).toBeGreaterThan(20);
    expect(p.lowestSun.value).toBeLessThan(-20);
  });

  it('has a single day with sunrise and sunset at the North Pole', () => {
    const pole = { latitude: 89.9, longitude: 0 };
    const trend = buildTrend(solarYear(pole, 2026, 'UTC'));
    const e = yearExtremes(trend, elevationAt(pole));
    expect(trend.days.filter((d) => d.sunriseMs !== null).length).toBeLessThanOrEqual(2);
    expect(e.earliestSunrise.index).toBe(e.latestSunrise.index);
    expect(e.longest.value).toBe(24);
    expect(e.shortest.value).toBe(0);
  });
});

describe('night length', () => {
  it('is the solar day minus the daylight, as in the wheel detail (Milan, 20 December 2026)', () => {
    const { days } = trendOf(45.46, 9.19, 'Europe/Rome', 2026);
    const day = days[dayIndexOf({ year: 2026, month: 12, day: 20 }, 2026)];
    expect(day.length + day.night).toBeCloseTo(24, 1);
    expect(day.night).toBeGreaterThan(15.1);
    expect(day.night).toBeLessThan(15.4);
  });
  it('is the whole solar day in the polar night and zero with the midnight sun', () => {
    const { days } = trendOf(69.65, 18.96, 'Europe/Oslo', 2026);
    for (const d of days) {
      if (d.polarNight && d.sunrise === null && d.sunset === null) expect(d.night).toBeGreaterThan(23.9);
      if (d.midnightSun && d.sunrise === null && d.sunset === null) expect(d.length).toBeGreaterThan(23.9);
    }
  });
});

describe('noon, azimuths and minute ticks', () => {
  const azimuthAt = (place: { latitude: number; longitude: number }) => (ms: number) => sunPosition(ms, place).azimuth;

  it('has the wall-clock noon with the daylight saving steps at Milan', () => {
    const { days } = trendOf(45.46, 9.19, 'Europe/Rome', 2026);
    const jumps = days.flatMap((d, i) => (d.jump ? [i] : []));
    expect(jumps).toHaveLength(2);
    // About 12:30 in winter (CET, longitude 9.19 E) and 13:30 in summer: the clock changes by an hour at the step.
    expect(days[0].noon).toBeGreaterThan(12.2);
    expect(days[0].noon).toBeLessThan(12.5);
    expect(days[jumps[0]].noon - days[jumps[0] - 1].noon).toBeGreaterThan(0.9);
    expect(days[jumps[1]].noon - days[jumps[1] - 1].noon).toBeLessThan(-0.9);
  });

  it('gives the azimuth of sunrise and sunset: north-east and north-west in summer, reversed in the south', () => {
    const milan = { latitude: 45.46, longitude: 9.19 };
    const june = dayIndexOf({ year: 2026, month: 6, day: 21 }, 2026);
    const a = eventAzimuths(buildTrend(solarYear(milan, 2026, 'Europe/Rome')), azimuthAt(milan));
    expect(a.sunrise[june]).toBeGreaterThan(53);
    expect(a.sunrise[june]).toBeLessThan(56);
    expect(a.sunset[june]).toBeGreaterThan(304);
    expect(a.sunset[june]).toBeLessThan(307);
    const sydney = { latitude: -33.87, longitude: 151.21 };
    const s = eventAzimuths(buildTrend(solarYear(sydney, 2026, 'Australia/Sydney')), azimuthAt(sydney));
    expect(s.sunrise[june]).toBeGreaterThan(60);
    expect(s.sunrise[june]).toBeLessThan(75);
    expect(s.sunrise[dayIndexOf({ year: 2026, month: 12, day: 21 }, 2026)]).toBeGreaterThan(110);
  });

  it('leaves gaps in the azimuths on the polar days at Tromso', () => {
    const tromso = { latitude: 69.65, longitude: 18.96 };
    const trend = buildTrend(solarYear(tromso, 2026, 'Europe/Oslo'));
    const a = eventAzimuths(trend, azimuthAt(tromso));
    trend.days.forEach((d, i) => {
      expect(a.sunrise[i] === null).toBe(d.sunriseMs === null);
      expect(a.sunset[i] === null).toBe(d.sunsetMs === null);
    });
    expect(a.sunrise.some((v) => v === null)).toBe(true);
  });

  it('keeps a series on one side of north and formats minutes of the day', () => {
    expect(aroundDegrees(359, 90)).toBe(-1);
    expect(aroundDegrees(52, 90)).toBe(52);
    expect(aroundDegrees(5, 270)).toBe(365);
    expect(aroundDegrees(null, 90)).toBeNull();
    expect(formatMinutes(750)).toBe('12:30');
    expect(formatMinutes(1450)).toBe('00:10');
  });

  it('picks tick steps in minutes and degrees', () => {
    expect(hourTicks([720, 780], 6, MINUTE_STEPS)).toEqual([720, 735, 750, 765, 780]);
    expect(hourTicks([690, 810], 6, MINUTE_STEPS)).toEqual([690, 720, 750, 780, 810]);
    expect(hourTicks([40, 140], 6, DEGREE_STEPS)).toEqual([40, 60, 80, 100, 120, 140]);
    expect(hourDomain([712, 748], 10)).toEqual([710, 750]);
  });
});

describe('twilightPeriods', () => {
  const periodsAt = (latitude: number, zone: string, year = 2026) => {
    const trend = trendOf(latitude, 0, zone, year);
    return { trend, rows: twilightPeriods(trend, (ms) => sunPosition(ms, { latitude, longitude: 0 }).elevation) };
  };
  const nights = (rows: ReturnType<typeof periodsAt>['rows']) => rows.filter((r) => r.kind === 'night');
  const dark = (rows: ReturnType<typeof periodsAt>['rows']) => rows.filter((r) => r.kind === 'day');

  it('finds none at mid latitudes in either hemisphere (Milan, Sydney)', () => {
    expect(
      twilightPeriods(
        trendOf(45.46, 9.19, 'Europe/Rome', 2026),
        (ms) => sunPosition(ms, { latitude: 45.46, longitude: 9.19 }).elevation,
      ),
    ).toEqual([]);
    expect(periodsAt(-33.87, 'UTC').rows).toEqual([]);
  });

  it('finds the thresholds at 62 N (midnight minimum -4.6 degrees), around the June solstice, and no dark days', () => {
    const { trend, rows } = periodsAt(62, 'UTC');
    expect(dark(rows)).toEqual([]);
    // Above -6 implies above -12 and -18: the lower thresholds hold at least the same nights.
    expect(nights(rows).map((r) => r.elevation)).toEqual([-6, -12, -18]);
    expect(rows[1].days).toBeGreaterThan(rows[0].days);
    const [period] = rows[0].periods;
    expect(rows[0].periods).toHaveLength(1);
    expect(rows[0].days).toBe(period.end - period.start + 1);
    expect(dateOfIndex(trend.year, period.start).month).toBeGreaterThanOrEqual(5);
    expect(dateOfIndex(trend.year, period.end).month).toBeLessThanOrEqual(7);
  });

  it('includes the midnight sun at Tromso, with larger periods for lower thresholds (no dark days: noon -3 degrees)', () => {
    const { rows } = periodsAt(69.65, 'UTC');
    expect(dark(rows)).toEqual([]);
    expect(rows.map((r) => r.elevation)).toEqual([-6, -12, -18]);
    expect(rows[0].days).toBeGreaterThan(60);
    expect(rows[1].days).toBeGreaterThan(rows[0].days);
    expect(rows[0].periods).toHaveLength(1);
  });

  it('gives two periods straddling the new year at 69.65 S', () => {
    const { rows } = periodsAt(-69.65, 'UTC');
    expect(rows[0].periods).toHaveLength(2);
    expect(rows[0].periods[0].start).toBe(0);
    expect(rows[0].periods[1].end).toBe(364);
    expect(rows[0].days).toBe(rows[0].periods.reduce((n, p) => n + p.end - p.start + 1, 0));
  });

  it('has bright nights then dark days, mirrored, at the two poles', () => {
    for (const latitude of [89.9, -89.9]) {
      const { rows } = periodsAt(latitude, 'UTC');
      expect(rows.map((r) => `${r.kind}${r.elevation}`)).toEqual([
        'night-6',
        'night-12',
        'night-18',
        'day-6',
        'day-12',
        'day-18',
      ]);
      // About half a year each: the Sun is above the horizon at midnight half of the year and below -6 at noon.
      expect(rows[0].days).toBeGreaterThan(170);
      expect(rows[3].days).toBeGreaterThan(140);
    }
    const north = periodsAt(89.9, 'UTC').rows;
    const south = periodsAt(-89.9, 'UTC').rows;
    expect(north[0].periods).toHaveLength(1);
    expect(south[0].periods).toHaveLength(2);
    expect(north[3].periods).toHaveLength(2);
    expect(south[3].periods).toHaveLength(1);
  });

  it('has dark days beyond about 73 degrees of latitude only', () => {
    expect(dark(periodsAt(75, 'UTC').rows).length).toBeGreaterThan(0);
    expect(dark(periodsAt(70, 'UTC').rows)).toEqual([]);
  });
});
