import { describe, expect, it } from 'vitest';

import {
  addDays,
  dailyEvents,
  dayOffset,
  type LocalDate,
  type MagicLightWindow,
  nextMagicLight,
  type Place,
  sunPosition,
} from '../../src/engine';

const STEP_MS = 10_000;
/** Brute-force scan step plus the precision of the engine's root finding. */
const TOLERANCE_MS = 40_000;

const places: Record<string, [Place, string]> = {
  tromso: [{ latitude: 69.6492, longitude: 18.9553 }, 'Europe/Oslo'],
  longyearbyen: [{ latitude: 78.2232, longitude: 15.6267 }, 'Arctic/Longyearbyen'],
  oslo: [{ latitude: 59.9139, longitude: 10.7522 }, 'Europe/Oslo'],
  milan: [{ latitude: 45.4642, longitude: 9.19 }, 'Europe/Rome'],
  quito: [{ latitude: -0.18, longitude: -78.47 }, 'America/Guayaquil'],
  sydney: [{ latitude: -33.8688, longitude: 151.2093 }, 'Australia/Sydney'],
};

interface Interval {
  kind: 'golden' | 'blue';
  start: number;
  end: number;
}

/** Maximal intervals of the solar day where the geometric elevation is inside a band, found by scanning. */
function scan(place: Place, from: number, to: number): Interval[] {
  const bandOf = (elevation: number) =>
    elevation >= 6 ? null : elevation >= -4 ? 'golden' : elevation >= -8 ? 'blue' : null;
  const found: Interval[] = [];
  let open: Interval | null = null;
  for (let t = from; t <= to; t += STEP_MS) {
    const band = bandOf(sunPosition(t, place).elevation);
    if (open && open.kind !== band) {
      open.end = t;
      found.push(open);
      open = null;
    }
    if (band && !open) open = { kind: band, start: t, end: t };
  }
  if (open) {
    open.end = to;
    found.push(open);
  }
  return found.sort((a, b) => a.start - b.start);
}

/** The engine's windows of the solar day of a date (they never cross the solar midnights), with the day's edges. */
function engineWindows(place: Place, zone: string, date: LocalDate) {
  const day = dailyEvents(place, date, zone);
  const from = day.previousSolarMidnight;
  const to = day.solarMidnight;
  const windows = nextMagicLight(place, zone, from - 1, { count: 8, horizonDays: 2 }).events.filter(
    (w) => w.start >= from - 1000 && w.start < to - 1000,
  );
  return { from, to, windows };
}

/** Compares the engine with the scan, merging windows that meet at the solar noon (they are one interval). */
function check(place: Place, zone: string, date: LocalDate): MagicLightWindow[] {
  const { from, to, windows } = engineWindows(place, zone, date);
  const expected = scan(place, from, to);
  expect(windows.map((w) => w.kind)).toEqual(expected.map((w) => w.kind));
  windows.forEach((w, i) => {
    expect(Math.abs(w.start - expected[i].start)).toBeLessThanOrEqual(TOLERANCE_MS);
    expect(Math.abs(w.end - expected[i].end)).toBeLessThanOrEqual(TOLERANCE_MS);
    expect(w.end).toBeLessThanOrEqual(to + 1000);
  });
  return windows;
}

function range(start: LocalDate, days: number, every = 1): LocalDate[] {
  return Array.from({ length: Math.floor(days / every) }, (_, i) => addDays(start, i * every));
}

describe('magic light windows against a brute-force scan', () => {
  it('Tromsø near the June solstice: golden hour around midnight without ever reaching -4 degrees', () => {
    const [place, zone] = places.tromso;
    const date = { year: 2027, month: 6, day: 21 };
    const day = dailyEvents(place, date, zone);
    expect(day.events.blueHourMorningEnd.kind).toBe('always-above');
    expect(day.midnightElevation).toBeGreaterThan(0);
    const windows = check(place, zone, date);
    expect(windows.map((w) => [w.kind, w.period])).toEqual([
      ['golden', 'morning'],
      ['golden', 'evening'],
    ]);
    // The first one starts at the solar midnight; the evening one ends at the next solar midnight, after the local
    // midnight of the date: the card marks it "+1 d".
    expect(windows[0].start).toBeCloseTo(day.previousSolarMidnight, -1);
    expect(windows[1].end).toBeCloseTo(day.solarMidnight, -1);
    expect(dayOffset(windows[1].end, date, zone)).toBe(1);
  });

  it('Tromsø near the December solstice: one golden hour around noon, polar night otherwise', () => {
    const [place, zone] = places.tromso;
    const windows = check(place, zone, { year: 2027, month: 12, day: 21 });
    expect(windows.map((w) => w.kind)).toEqual(['blue', 'golden', 'blue']);
    expect(windows[1].period).toBe('morning');
  });

  it('Longyearbyen: midnight sun has no windows, deep polar night neither', () => {
    const [place, zone] = places.longyearbyen;
    expect(check(place, zone, { year: 2027, month: 6, day: 21 })).toEqual([]);
    expect(check(place, zone, { year: 2027, month: 12, day: 21 })).toEqual([]);
  });

  it('follows the scan day by day where the Sun stops crossing -4 degrees (Tromsø, spring and summer)', () => {
    const [place, zone] = places.tromso;
    for (const date of range({ year: 2027, month: 5, day: 1 }, 100, 3)) check(place, zone, date);
  });

  it('does not duplicate or lose a window across consecutive days', () => {
    const [place, zone] = places.tromso;
    const all = nextMagicLight(place, zone, Date.UTC(2027, 4, 20), { count: 400, horizonDays: 90 }).events;
    for (let i = 1; i < all.length; i++) {
      expect(all[i].start).toBeGreaterThanOrEqual(all[i - 1].start);
      // Windows of the same kind that touch are the two sides of a solar midnight, never an overlap.
      if (all[i].kind === all[i - 1].kind) expect(all[i].start).toBeGreaterThanOrEqual(all[i - 1].end - 1000);
    }
    // Where the Sun stays in the golden band for days, each solar day gives its two windows back to back.
    const around = all.filter((w) => w.start > Date.UTC(2027, 5, 15) && w.start < Date.UTC(2027, 5, 25));
    expect(around.length).toBe(20);
  });

  it.each(['oslo', 'milan', 'quito', 'sydney'])('%s over a year', (name) => {
    const [place, zone] = places[name];
    for (const date of range({ year: 2027, month: 1, day: 3 }, 360, 30)) check(place, zone, date);
  });

  it('keeps the four windows of a mid-latitude day', () => {
    const [place, zone] = places.milan;
    const windows = check(place, zone, { year: 2027, month: 6, day: 1 });
    expect(windows.map((w) => `${w.kind}-${w.period}`)).toEqual([
      'blue-morning',
      'golden-morning',
      'golden-evening',
      'blue-evening',
    ]);
  });
});
