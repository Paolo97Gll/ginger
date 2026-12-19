import { describe, expect, it } from 'vitest';

import type { Location } from '../../src/app/types';
import { addDays, dailyEvents, type LocalDate, startOfLocalDate } from '../../src/engine';
import {
  angleOf,
  angleOfPoint,
  arcPath,
  buildWheelModel,
  followAngle,
  type ModelOptions,
  polarPoint,
  ringSegmentPath,
  stepTime,
  timeOfAngle,
  type WheelModel,
  wheelModel,
} from '../../src/wheel/geometry';

function place(name: string, latitude: number, longitude: number, timezone: string, elevation = 0): Location {
  return { name, latitude, longitude, timezone, elevation, source: 'city' };
}

const milan = place('Milan', 45.4642, 9.19, 'Europe/Rome', 120);
const tromso = place('Tromsø', 69.6492, 18.9553, 'Europe/Oslo');
const alert = place('Alert', 85, -62, 'America/Toronto');
const reykjavik = place('Reykjavik', 64.1466, -21.9426, 'Atlantic/Reykjavik');
const oslo = place('Oslo', 59.9139, 10.7522, 'Europe/Oslo');
const sydney = place('Sydney', -33.8688, 151.2093, 'Australia/Sydney');
const kiritimati = place('Kiritimati', 1.87, -157.4, 'Pacific/Kiritimati');
const apia = place('Apia', -13.8333, -171.7667, 'Pacific/Apia');

const options: ModelOptions = { showMagicLight: true, elevationCorrection: true };
const day = (year: number, month: number, d: number): LocalDate => ({ year, month, day: d });
const phases = (model: WheelModel) => model.segments.map((s) => s.phase);

/** Event instants of the three solar days around a date that fall strictly inside the local day. */
function engineTimes(location: Location, date: LocalDate, model: WheelModel, correction = true): number[] {
  const times: number[] = [];
  for (const offset of [-1, 0, 1]) {
    const daily = dailyEvents(location, addDays(date, offset), location.timezone, { elevationCorrection: correction });
    for (const r of Object.values(daily.events)) {
      if (r.kind === 'time' && r.time > model.startTime && r.time < model.endTime) times.push(r.time);
    }
  }
  return times.sort((a, b) => a - b);
}

/** Structural invariants every model must satisfy. */
function expectConsistent(location: Location, date: LocalDate, model: WheelModel, correction = true) {
  const { segments } = model;
  expect(segments.length).toBeGreaterThan(0);
  expect(segments[0].start).toBe(0);
  expect(segments[segments.length - 1].end).toBe(360);
  for (let i = 1; i < segments.length; i++) {
    expect(segments[i].start).toBe(segments[i - 1].end);
    expect(segments[i].startTime).toBe(segments[i - 1].endTime);
    expect(segments[i].phase).not.toBe(segments[i - 1].phase);
  }
  // Every internal boundary is an engine event; every engine event that changes the band is a boundary.
  const boundaries = segments.slice(1).map((s) => s.startTime);
  const times = engineTimes(location, date, model, correction);
  for (const b of boundaries) expect(times).toContain(b);
  for (const a of model.arcs) {
    expect(a.end).toBeGreaterThan(a.start);
    for (const time of [a.startTime, a.endTime]) {
      if (time !== model.startTime && time !== model.endTime) expect(times).toContain(time);
    }
  }
}

describe('dial geometry', () => {
  it('puts midnight at the bottom, 06 left, noon top and 18 right', () => {
    const near = (p: number[], x: number, y: number) => {
      expect(p[0]).toBeCloseTo(x, 6);
      expect(p[1]).toBeCloseTo(y, 6);
    };
    near(polarPoint(0, 100), 150, 250);
    near(polarPoint(90, 100), 50, 150);
    near(polarPoint(180, 100), 150, 50);
    near(polarPoint(270, 100), 250, 150);
  });

  it('maps instants to angles over the local day and clamps', () => {
    const model = buildWheelModel(milan, day(2026, 3, 20), options);
    const start = model.startTime;
    expect(angleOf(model, start)).toBe(0);
    expect(angleOf(model, start + 6 * 3_600_000)).toBeCloseTo(90, 9);
    expect(angleOf(model, start + 12 * 3_600_000)).toBeCloseTo(180, 9);
    expect(angleOf(model, start + 18 * 3_600_000)).toBeCloseTo(270, 9);
    expect(angleOf(model, start - 5)).toBe(0);
    expect(angleOf(model, model.endTime + 5)).toBe(360);
  });

  it('draws a full turn as two halves', () => {
    expect(ringSegmentPath(0, 360).match(/Z/g)).toHaveLength(2);
    expect(ringSegmentPath(10, 50).match(/Z/g)).toHaveLength(1);
    expect(arcPath(0, 360).match(/M/g)).toHaveLength(2);
  });
});

describe('wheel model', () => {
  it('mid-latitude equinox: full symmetric sequence of bands', () => {
    const date = day(2026, 3, 20);
    const model = buildWheelModel(milan, date, options);
    expect(phases(model)).toEqual([
      'night',
      'astronomical',
      'nautical',
      'civil',
      'day',
      'civil',
      'nautical',
      'astronomical',
      'night',
    ]);
    expectConsistent(milan, date, model);
    const day5 = model.segments[4];
    expect(day5.start).toBeLessThan(180);
    expect(day5.end).toBeGreaterThan(180);
    // Sunrise and sunset are the engine ones.
    const daily = dailyEvents(milan, date, milan.timezone);
    expect(day5.startTime).toBe(daily.events.sunrise.kind === 'time' ? daily.events.sunrise.time : NaN);
    expect(day5.endTime).toBe(daily.events.sunset.kind === 'time' ? daily.events.sunset.time : NaN);
  });

  it('makes adjacent golden and blue arcs meet at exactly the same angle', () => {
    const model = buildWheelModel(milan, day(2026, 3, 20), options);
    let junctions = 0;
    for (let i = 1; i < model.arcs.length; i++) {
      const [before, after] = [model.arcs[i - 1], model.arcs[i]];
      if (before.endTime !== after.startTime) continue;
      junctions++;
      expect(after.start).toBe(before.end);
    }
    expect(junctions).toBeGreaterThan(0);
  });

  it('never merges segments across midnight: the day axis is not circular in time', () => {
    const model = buildWheelModel(milan, day(2026, 3, 20), options);
    const [first, last] = [model.segments[0], model.segments[model.segments.length - 1]];
    expect(first.phase).toBe(last.phase);
    expect(model.segments.length).toBeGreaterThan(2);
    expect(first.start).toBe(0);
    expect(last.end).toBe(360);
    expect(model.ticks[0]).toMatchObject({ angle: 0, hour: 0 });
  });

  it('draws golden and blue arcs only when asked, with the engine thresholds', () => {
    const date = day(2026, 3, 20);
    const model = buildWheelModel(milan, date, options);
    expect(model.arcs.map((a) => a.kind)).toEqual(['blue', 'golden', 'golden', 'blue']);
    const daily = dailyEvents(milan, date, milan.timezone);
    const time = (r: (typeof daily.events)[keyof typeof daily.events]) => (r.kind === 'time' ? r.time : NaN);
    expect(model.arcs[0].startTime).toBe(time(daily.events.blueHourMorningStart));
    expect(model.arcs[0].endTime).toBe(time(daily.events.blueHourMorningEnd));
    expect(model.arcs[1].endTime).toBe(time(daily.events.goldenHourMorningEnd));
    expect(model.arcs[2].startTime).toBe(time(daily.events.goldenHourEveningStart));
    expect(model.arcs[3].endTime).toBe(time(daily.events.blueHourEveningEnd));
    expect(buildWheelModel(milan, date, { ...options, showMagicLight: false }).arcs).toEqual([]);
  });

  it('polar night is a single full segment', () => {
    const date = day(2026, 12, 21);
    const model = buildWheelModel(alert, date, options);
    expect(model.segments).toHaveLength(1);
    expect(model.segments[0]).toMatchObject({ phase: 'night', start: 0, end: 360 });
    expect(model.arcs).toEqual([]);
  });

  it('Tromsø in December has no day band, in June it is all day with golden light around midnight', () => {
    const winter = buildWheelModel(tromso, day(2026, 12, 21), options);
    expect(phases(winter)).not.toContain('day');
    expectConsistent(tromso, day(2026, 12, 21), winter);
    const summer = buildWheelModel(tromso, day(2026, 6, 21), options);
    expect(summer.segments).toHaveLength(1);
    expect(summer.segments[0].phase).toBe('day');
    expect(summer.arcs.map((a) => a.kind)).toEqual(['golden', 'golden']);
    expect(summer.arcs[0].start).toBeLessThan(10);
  });

  it('white night: Reykjavik in June never leaves civil twilight, Oslo has no astronomical night', () => {
    const date = day(2026, 6, 21);
    const rey = buildWheelModel(reykjavik, date, options);
    // The zone is UTC, 1.5 h ahead of the solar time: the darkest moment is after local midnight.
    expect(phases(rey)).toEqual(['day', 'civil', 'day']);
    expectConsistent(reykjavik, date, rey);
    expect(rey.arcs.every((a) => a.kind === 'golden')).toBe(true);
    const osl = buildWheelModel(oslo, date, options);
    expect(phases(osl)).not.toContain('astronomical');
    expect(phases(osl)).not.toContain('night');
    // The Sun goes below -4 but never reaches -8: a blue arc exists around midnight without a -8 crossing.
    expect(osl.arcs.some((a) => a.kind === 'blue')).toBe(true);
    expectConsistent(oslo, date, osl);
  });

  it('southern hemisphere: summer day, noon at the top', () => {
    const date = day(2026, 12, 18);
    const model = buildWheelModel(sydney, date, options);
    expectConsistent(sydney, date, model);
    const daily = dailyEvents(sydney, date, sydney.timezone);
    const noon = angleOf(model, daily.solarNoon);
    expect(Math.abs(noon - 180)).toBeLessThan(30);
    const containing = model.segments.find((s) => s.start <= noon && noon <= s.end);
    expect(containing.phase).toBe('day');
  });

  it('works for the extreme zones UTC+14 and UTC+13 and a skipped date', () => {
    for (const [loc, date] of [
      [kiritimati, day(2026, 6, 1)],
      [apia, day(2026, 6, 1)],
    ] as const) {
      const model = buildWheelModel(loc, date, options);
      expect(model.endTime - model.startTime).toBe(24 * 3_600_000);
      expectConsistent(loc, date, model);
    }
    const skipped = buildWheelModel(apia, day(2011, 12, 30), options);
    expect(skipped.segments).toHaveLength(1);
    expect(skipped.ticks).toEqual([]);
    expect(angleOf(skipped, skipped.startTime + 1000)).toBe(0);
  });

  it('keeps the dial closed on 23 and 25 hour days and ticks at real clock hours', () => {
    const spring = day(2026, 3, 29);
    const short = buildWheelModel(milan, spring, options);
    expect(short.endTime - short.startTime).toBe(23 * 3_600_000);
    expect(short.ticks).toHaveLength(23);
    expect(short.ticks.map((t) => t.hour)).not.toContain(2);
    expect(short.ticks.find((t) => t.hour === 12).angle).toBeCloseTo((11 / 23) * 360, 9);
    expectConsistent(milan, spring, short);
    const autumn = day(2026, 10, 25);
    const long = buildWheelModel(milan, autumn, options);
    expect(long.endTime - long.startTime).toBe(25 * 3_600_000);
    expect(long.ticks).toHaveLength(25);
    expect(long.ticks.filter((t) => t.hour === 2)).toHaveLength(2);
    expect(long.ticks.find((t) => t.hour === 12).angle).toBeCloseTo((13 / 25) * 360, 9);
    expectConsistent(milan, autumn, long);
    const normal = buildWheelModel(milan, day(2026, 6, 1), options);
    expect(normal.ticks).toHaveLength(24);
    expect(normal.ticks.filter((t) => t.label).map((t) => t.label)).toEqual([
      '00',
      '03',
      '06',
      '09',
      '12',
      '15',
      '18',
      '21',
    ]);
    expect(normal.ticks.find((t) => t.hour === 6).angle).toBe(90);
  });

  it('includes events of adjacent solar days that fall after or before local midnight', () => {
    // Far west of the zone meridian: the sunset of the previous solar day falls early on the local date.
    const west = place('West', 10, -170, 'UTC');
    const date = day(2026, 3, 20);
    const model = buildWheelModel(west, date, options);
    expectConsistent(west, date, model);
    const previous = dailyEvents(west, addDays(date, -1), 'UTC');
    expect(previous.events.sunset.kind === 'time' && previous.events.sunset.time).toBeGreaterThan(model.startTime);
    expect(model.segments[0].phase).toBe('day');
    expect(model.segments[0].endTime).toBe(previous.events.sunset.kind === 'time' ? previous.events.sunset.time : NaN);
    const east = place('East', 10, 170, 'UTC');
    expectConsistent(east, date, buildWheelModel(east, date, options));
  });

  it('is consistent over a year scan of polar and tropical places', () => {
    for (const loc of [tromso, alert, sydney, kiritimati]) {
      for (let d = 0; d < 366; d += 3) {
        const date = addDays(day(2026, 1, 1), d);
        expectConsistent(loc, date, buildWheelModel(loc, date, options));
      }
    }
  });

  it('honours the elevation correction in sunrise and sunset', () => {
    const mountain = place('Peak', 46, 8, 'Europe/Zurich', 4000);
    const date = day(2026, 6, 1);
    const on = buildWheelModel(mountain, date, options);
    const off = buildWheelModel(mountain, date, { ...options, elevationCorrection: false });
    const sunrise = (m: WheelModel) => m.segments.find((s) => s.phase === 'day').startTime;
    expect(sunrise(on)).toBeLessThan(sunrise(off));
    expectConsistent(mountain, date, on);
    expectConsistent(mountain, date, off, false);
  });

  it('memoizes per place, date and options', () => {
    const a = wheelModel(milan, day(2026, 5, 1), options);
    expect(wheelModel({ ...milan }, day(2026, 5, 1), { ...options })).toBe(a);
    expect(wheelModel(milan, day(2026, 5, 2), options)).not.toBe(a);
    expect(wheelModel(milan, day(2026, 5, 1), { ...options, showMagicLight: false })).not.toBe(a);
    expect(wheelModel(milan, day(2026, 5, 1), { ...options, elevationCorrection: false })).not.toBe(a);
    expect(startOfLocalDate(day(2026, 5, 1), milan.timezone)).toBe(a.startTime);
  });
});

describe('dragging the Sun marker', () => {
  const day = { startTime: Date.UTC(2026, 5, 1, 22), endTime: Date.UTC(2026, 5, 2, 22) };

  it('reads the angle of a point of the dial (noon on top, midnight at the bottom)', () => {
    for (const angle of [0, 45, 180, 270, 359]) {
      const [x, y] = polarPoint(angle, 101);
      expect(angleOfPoint(x, y)).toBeCloseTo(angle, 6);
    }
  });

  it('maps angles to minutes of the day, never past 23:59:59', () => {
    expect(timeOfAngle(day, 0)).toBe(day.startTime);
    expect(timeOfAngle(day, 180)).toBe(day.startTime + 12 * 3_600_000);
    expect(timeOfAngle(day, 180.04)).toBe(day.startTime + 12 * 3_600_000); // snapped to the minute
    expect(timeOfAngle(day, 360)).toBe(day.endTime - 1000);
  });

  it('does not wrap around midnight', () => {
    expect(followAngle(200, 190)).toBe(200);
    expect(followAngle(10, 350)).toBe(360);
    expect(followAngle(355, 5)).toBe(0);
  });

  it('steps by minutes inside the day', () => {
    const noon = day.startTime + 12 * 3_600_000 + 30_000;
    expect(stepTime(day, noon, 1)).toBe(day.startTime + 12 * 3_600_000 + 60_000);
    expect(stepTime(day, noon, -15)).toBe(day.startTime + 12 * 3_600_000 - 15 * 60_000);
    expect(stepTime(day, day.startTime + 30_000, -1)).toBe(day.startTime);
    expect(stepTime(day, day.endTime - 1000, 15)).toBe(day.endTime - 1000);
  });
});
