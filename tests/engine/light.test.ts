import { describe, expect, it } from 'vitest';

import {
  dailyEvents,
  dayOffset,
  lightPhaseForElevation,
  lightState,
  localDateOf,
  nextEvents,
  nextMagicLight,
  type Place,
} from '../../src/engine';

const london: Place = { latitude: 51.5074, longitude: -0.1278 };
const tromso: Place = { latitude: 69.6492, longitude: 18.9553 };
const longyearbyen: Place = { latitude: 78.2232, longitude: 15.6267 };
const reykjavik: Place = { latitude: 64.1466, longitude: -21.9426 };
const northPole: Place = { latitude: 90, longitude: 0 };

describe('light phase', () => {
  it('follows the elevation thresholds, bounds inclusive below', () => {
    expect(lightPhaseForElevation(10)).toBe('day');
    expect(lightPhaseForElevation(6)).toBe('day');
    expect(lightPhaseForElevation(2)).toBe('goldenHour');
    expect(lightPhaseForElevation(-4)).toBe('goldenHour');
    expect(lightPhaseForElevation(-5)).toBe('blueHour');
    expect(lightPhaseForElevation(-6)).toBe('blueHour');
    expect(lightPhaseForElevation(-8)).toBe('blueHour');
    expect(lightPhaseForElevation(-8.01)).toBe('nauticalTwilight');
    expect(lightPhaseForElevation(-10)).toBe('nauticalTwilight');
    expect(lightPhaseForElevation(-15)).toBe('astronomicalTwilight');
    expect(lightPhaseForElevation(-30)).toBe('night');
  });

  it('gives the next transition and the light remaining', () => {
    // London, midday of the 2026 summer solstice (UTC+1): the next change is the evening golden hour.
    const noon = Date.UTC(2026, 5, 21, 11);
    const day = lightState(london, 'Europe/London', noon);
    expect(day.phase).toBe('day');
    expect(day.next?.event).toBe('goldenHourEveningStart');
    expect(day.next?.from).toBe('day');
    expect(day.next?.to).toBe('goldenHour');
    // The phase transitions are the golden hour, the blue hour (-4) and the end of the blue hour (-8).
    let transition = day.next;
    const seen: string[] = [];
    while (transition && transition.event !== 'blueHourEveningEnd') {
      seen.push(transition.event);
      transition = lightState(london, 'Europe/London', transition.time + 1000).next;
    }
    expect(seen).toEqual(['goldenHourEveningStart', 'blueHourEveningStart']);
    expect(transition?.event).toBe('blueHourEveningEnd');
    expect(transition?.to).toBe('nauticalTwilight');
    // Civil dusk (-6) is no phase change but is still available as an event, inside the blue hour.
    const civil = nextEvents(london, 'Europe/London', noon, { count: 1, types: ['civilDusk'] }).events[0];
    expect(civil.time).toBeLessThan(transition!.time);
    expect(lightState(london, 'Europe/London', civil.time - 1000).phase).toBe('blueHour');
    expect(lightState(london, 'Europe/London', civil.time + 1000).phase).toBe('blueHour');
    expect(transition!.time - noon).toBeGreaterThan(9 * 3_600_000);
  });

  it('looks across midnight for the next dawn', () => {
    const night = Date.UTC(2026, 11, 21, 23);
    const state = lightState(london, 'Europe/London', night);
    expect(state.phase).toBe('night');
    expect(state.next?.event).toBe('astronomicalDawn');
    expect(state.next!.time).toBeGreaterThan(night);
    expect(state.next!.time - night).toBeLessThan(10 * 3_600_000);
  });

  it('reports no transition within the horizon when there is none', () => {
    // The Sun stays between +6 and +23 degrees for months at the north pole.
    const solstice = Date.UTC(2026, 5, 21);
    expect(lightState(northPole, 'UTC', solstice, { horizonDays: 30 })).toMatchObject({ phase: 'day', next: null });
    const long = lightState(northPole, 'UTC', solstice);
    expect(long.next).not.toBeNull();
    expect(long.next!.time).toBeGreaterThan(Date.UTC(2026, 7, 1));
  });
});

describe('next events', () => {
  it('returns increasing instants after now, across the day boundary', () => {
    const now = Date.UTC(2026, 2, 14, 22, 30);
    const { events, complete } = nextEvents(london, 'Europe/London', now, { count: 8 });
    expect(complete).toBe(true);
    expect(events).toHaveLength(8);
    events.forEach((event, i) => {
      expect(event.time).toBeGreaterThan(now);
      if (i > 0) expect(event.time).toBeGreaterThan(events[i - 1].time);
    });
    expect(events.slice(0, 2).map((e) => e.type)).toEqual(['solarMidnight', 'astronomicalDawn']);
    expect(new Set(events.map((e) => e.type)).size).toBe(8);
  });

  it('keeps the late events of the previous solar day: sunset after local midnight', () => {
    const zone = 'Atlantic/Reykjavik';
    const now = Date.UTC(2026, 5, 21, 20);
    const { events } = nextEvents(reykjavik, zone, now, { count: 1, types: ['sunset'] });
    expect(events).toHaveLength(1);
    expect(dayOffset(events[0].time, localDateOf(now, zone), zone)).toBe(1);
    // Asked at 23:30 local the sunset (a few minutes after midnight) is still the next event of its type.
    const later = nextEvents(reykjavik, zone, Date.UTC(2026, 5, 21, 23, 30), { count: 1, types: ['sunset'] });
    expect(later.events[0].time).toBe(events[0].time);
  });

  it('finds events weeks away in the polar region, and says when the horizon is too short', () => {
    const zone = 'Europe/Oslo';
    const now = Date.UTC(2026, 11, 10);
    const far = nextEvents(tromso, zone, now, { count: 1, types: ['sunrise'] });
    expect(far.complete).toBe(true);
    expect(far.events[0].time).toBeGreaterThan(Date.UTC(2027, 0, 10));
    expect(far.events[0].time).toBeLessThan(Date.UTC(2027, 0, 25));
    const short = nextEvents(tromso, zone, now, { count: 1, types: ['sunrise'], horizonDays: 10 });
    expect(short).toEqual({ events: [], complete: false });
  });

  it('always has the transits, even at the pole', () => {
    const { events, complete } = nextEvents(northPole, 'UTC', Date.UTC(2026, 5, 21), {
      count: 3,
      types: ['solarNoon'],
    });
    expect(complete).toBe(true);
    expect(events).toHaveLength(3);
  });
});

describe('magic light', () => {
  const zone = 'Europe/London';

  it('lists the next two windows in order', () => {
    const { events, complete } = nextMagicLight(london, zone, Date.UTC(2026, 5, 21, 12));
    expect(complete).toBe(true);
    expect(events.map((w) => [w.kind, w.period, w.active])).toEqual([
      ['golden', 'evening', false],
      ['blue', 'evening', false],
    ]);
    expect(events[0].end).toBe(events[1].start);
    expect(events[0].start).toBeGreaterThan(Date.UTC(2026, 5, 21, 19));
    expect(events[0].start).toBeLessThan(Date.UTC(2026, 5, 21, 20));
  });

  it('includes the window in progress and continues into the next morning', () => {
    const afterBlue = nextMagicLight(london, zone, Date.UTC(2026, 11, 21, 16), { count: 3 }).events;
    expect(afterBlue[0].active).toBe(true);
    expect(afterBlue[0].start).toBeLessThanOrEqual(Date.UTC(2026, 11, 21, 16));
    expect(afterBlue.map((w) => w.start)).toEqual([...afterBlue.map((w) => w.start)].sort((a, b) => a - b));
    const morning = nextMagicLight(london, zone, Date.UTC(2026, 11, 21, 20), { count: 2 }).events;
    expect(morning.map((w) => [w.kind, w.period])).toEqual([
      ['blue', 'morning'],
      ['golden', 'morning'],
    ]);
    expect(morning[0].start).toBeGreaterThan(Date.UTC(2026, 11, 21, 20));
  });

  it('lists the blue hour of a white night even though the Sun never reaches -8 degrees', () => {
    // Oslo near the solstice: the Sun only gets to about -6.7 degrees at midnight.
    const oslo: Place = { latitude: 59.9139, longitude: 10.7522 };
    const day = dailyEvents(oslo, { year: 2026, month: 6, day: 21 }, 'Europe/Oslo');
    expect(day.events.blueHourMorningStart.kind).toBe('always-above');
    expect(day.events.blueHourEveningEnd.kind).toBe('always-above');
    expect(day.events.civilDusk.kind).toBe('time');
    const windows = nextMagicLight(oslo, 'Europe/Oslo', Date.UTC(2026, 5, 21, 10), { count: 3 }).events;
    expect(windows.map((w) => w.kind)).toEqual(['golden', 'blue', 'blue']);
    expect(lightPhaseForElevation(-6.7)).toBe('blueHour');
  });

  it('skips windows that do not exist in the midnight sun', () => {
    const { events } = nextMagicLight(longyearbyen, 'Arctic/Longyearbyen', Date.UTC(2026, 5, 21), { count: 2 });
    expect(events).toHaveLength(2);
    for (const w of events) {
      expect(w.end).toBeGreaterThan(w.start);
      expect(w.start).toBeGreaterThan(Date.UTC(2026, 6, 1));
    }
  });

  it('reports a short horizon', () => {
    expect(
      nextMagicLight(longyearbyen, 'Arctic/Longyearbyen', Date.UTC(2026, 5, 21), { count: 2, horizonDays: 5 }),
    ).toEqual({
      events: [],
      complete: false,
    });
  });
});
