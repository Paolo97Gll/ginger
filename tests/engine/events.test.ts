import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type DailyEvents,
  dailyEvents,
  dayOffset,
  horizonDip,
  type LocalDate,
  type Place,
  solarYear,
  sunPosition,
  YEAR_STATE,
} from '../../src/engine';

const london: Place = { latitude: 51.5074, longitude: -0.1278 };
const tromso: Place = { latitude: 69.6492, longitude: 18.9553 };
const reykjavik: Place = { latitude: 64.1466, longitude: -21.9426 };
const sydney: Place = { latitude: -33.8688, longitude: 151.2093 };
const ushuaia: Place = { latitude: -54.8019, longitude: -68.303 };
const date = (year: number, month: number, day: number): LocalDate => ({ year, month, day });

function timeOf(day: DailyEvents, type: keyof DailyEvents['events']): number {
  const result = day.events[type];
  if (result.kind !== 'time') throw new Error(`${type} is ${result.kind}`);
  return result.time;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('daily events', () => {
  it('matches published London values on the 2024 summer solstice', () => {
    const day = dailyEvents(london, date(2024, 6, 21), 'Europe/London');
    // Sunrise 04:43 BST and sunset 21:21 BST.
    expect(Math.abs(timeOf(day, 'sunrise') - Date.UTC(2024, 5, 21, 3, 43))).toBeLessThan(60_000);
    expect(Math.abs(timeOf(day, 'sunset') - Date.UTC(2024, 5, 21, 20, 21))).toBeLessThan(60_000);
    expect(day.events.astronomicalDusk.kind).toBe('always-above');
    expect(day.events.astronomicalDawn.kind).toBe('always-above');
    expect(day.events.nauticalDusk.kind).toBe('time');
  });

  it('orders the events chronologically on an ordinary day', () => {
    const day = dailyEvents({ latitude: 41.9028, longitude: 12.4964 }, date(2026, 10, 15), 'Europe/Rome');
    const order = [
      'astronomicalDawn',
      'nauticalDawn',
      'blueHourMorningStart',
      'civilDawn',
      'blueHourMorningEnd',
      'sunrise',
      'goldenHourMorningEnd',
      'goldenHourEveningStart',
      'sunset',
      'blueHourEveningStart',
      'civilDusk',
      'blueHourEveningEnd',
      'nauticalDusk',
      'astronomicalDusk',
    ] as const;
    const times = order.map((type) => timeOf(day, type));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(day.previousSolarMidnight).toBeLessThan(times[0]);
    expect(day.solarNoon).toBeGreaterThan(times[6]);
    expect(day.solarNoon).toBeLessThan(times[7]);
    expect(day.solarMidnight).toBeGreaterThan(times[13]);
    expect(day.dayLengthSeconds).toBeCloseTo((times[8] - times[5]) / 1000, 3);
  });

  it('has a 12 h 07 day at the equator on the equinox', () => {
    const day = dailyEvents({ latitude: 0, longitude: 0 }, date(2026, 3, 20), 'UTC');
    expect(Math.abs(day.dayLengthSeconds / 60 - 727)).toBeLessThan(2);
  });

  it('lowers the horizon with the observer elevation, for sunrise and sunset only', () => {
    expect(horizonDip(0)).toBe(0);
    expect(horizonDip(undefined)).toBe(0);
    expect(horizonDip(3000)).toBeCloseTo(0.0293 * Math.sqrt(3000), 10);
    const high: Place = { ...london, elevation: 3000 };
    const day = dailyEvents(high, date(2026, 6, 21), 'Europe/London');
    const sea = dailyEvents(london, date(2026, 6, 21), 'Europe/London');
    const off = dailyEvents(high, date(2026, 6, 21), 'Europe/London', { elevationCorrection: false });
    // The geometric elevation at the event is the standard horizon lowered by the dip.
    const dip = horizonDip(3000);
    expect(sunPosition(timeOf(day, 'sunrise'), high).elevation).toBeCloseTo(-0.833 - dip, 3);
    expect(sunPosition(timeOf(day, 'sunset'), high).elevation).toBeCloseTo(-0.833 - dip, 3);
    expect(timeOf(day, 'sunrise')).toBeLessThan(timeOf(sea, 'sunrise'));
    expect(timeOf(day, 'sunset')).toBeGreaterThan(timeOf(sea, 'sunset'));
    expect(off).toEqual(dailyEvents(london, date(2026, 6, 21), 'Europe/London', { elevationCorrection: false }));
    expect(off.events.sunrise).toEqual(sea.events.sunrise);
    expect(day.events.civilDawn).toEqual(sea.events.civilDawn);
    expect(day.events.goldenHourMorningEnd).toEqual(sea.events.goldenHourMorningEnd);
    // Elevation undefined or 0 changes nothing.
    expect(dailyEvents({ ...london, elevation: 0 }, date(2026, 6, 21), 'Europe/London')).toEqual(sea);
  });
});

describe('absent events', () => {
  it('reports polar night in Tromso', () => {
    const day = dailyEvents(tromso, date(2026, 12, 21), 'Europe/Oslo');
    expect(day.events.sunrise.kind).toBe('always-below');
    expect(day.events.sunset.kind).toBe('always-below');
    expect(day.dayLengthSeconds).toBe(0);
    // The Sun gets to about -3 degrees at noon: civil twilight still happens.
    expect(day.events.civilDawn.kind).toBe('time');
    expect(day.events.civilDusk.kind).toBe('time');
    expect(day.events.goldenHourMorningEnd.kind).toBe('always-below');
  });

  it('reports the midnight sun in Tromso', () => {
    const day = dailyEvents(tromso, date(2026, 6, 21), 'Europe/Oslo');
    expect(day.events.sunrise.kind).toBe('always-above');
    expect(day.events.sunset.kind).toBe('always-above');
    expect(day.events.astronomicalDawn.kind).toBe('always-above');
    expect(Math.abs(day.dayLengthSeconds - 86400)).toBeLessThan(60);
  });

  it('puts the sunset after local midnight and the sunrise before it, at high latitude', () => {
    // Reykjavik in June: the Sun sets just after local midnight.
    const iceland = dailyEvents(reykjavik, date(2026, 6, 21), 'Atlantic/Reykjavik');
    expect(dayOffset(timeOf(iceland, 'sunset'), date(2026, 6, 21), 'Atlantic/Reykjavik')).toBe(1);
    expect(dayOffset(timeOf(iceland, 'sunrise'), date(2026, 6, 21), 'Atlantic/Reykjavik')).toBe(0);
    expect(iceland.events.civilDusk.kind).toBe('always-above');
    expect(iceland.events.astronomicalDusk.kind).toBe('always-above');
    // The same place with a zone far behind solar time: the sunrise belongs to the previous local date.
    const late = dailyEvents({ latitude: 64, longitude: 0 }, date(2026, 6, 21), 'Etc/GMT+6');
    expect(dayOffset(timeOf(late, 'sunrise'), date(2026, 6, 21), 'Etc/GMT+6')).toBe(-1);
    expect(dayOffset(timeOf(late, 'sunset'), date(2026, 6, 21), 'Etc/GMT+6')).toBe(0);
    const early = dailyEvents({ latitude: 64, longitude: 0 }, date(2026, 6, 21), 'Etc/GMT-6');
    expect(dayOffset(timeOf(early, 'sunset'), date(2026, 6, 21), 'Etc/GMT-6')).toBe(1);
  });

  it('has days with only a sunrise or only a sunset around the polar day', () => {
    const year = solarYear(tromso, 2026, 'Europe/Oslo');
    let onlySunrise = 0;
    let onlySunset = 0;
    let midnightSun = 0;
    let polarNight = 0;
    for (let i = 0; i < year.days; i++) {
      const rise = year.sunriseState[i];
      const set = year.sunsetState[i];
      expect(rise === YEAR_STATE.none || set === YEAR_STATE.none).toBe(false);
      if (rise === YEAR_STATE.time && set === YEAR_STATE.alwaysAbove) onlySunrise++;
      if (rise === YEAR_STATE.alwaysAbove && set === YEAR_STATE.time) onlySunset++;
      if (rise === YEAR_STATE.alwaysAbove && set === YEAR_STATE.alwaysAbove) midnightSun++;
      if (rise === YEAR_STATE.alwaysBelow && set === YEAR_STATE.alwaysBelow) polarNight++;
    }
    expect(onlySunrise).toBeGreaterThan(0);
    expect(onlySunset).toBeGreaterThan(0);
    // Tromso: midnight sun about 20 May - 22 July, polar night about 27 November - 15 January.
    expect(midnightSun).toBeGreaterThan(55);
    expect(midnightSun).toBeLessThan(70);
    expect(polarNight).toBeGreaterThan(44);
    expect(polarNight).toBeLessThan(56);
    for (let i = 1; i < year.days; i++)
      expect(Math.abs(year.dayLength[i] - year.dayLength[i - 1])).toBeLessThan(2 * 3600);
  });

  it('is polar day or night at the poles and never NaN', () => {
    for (const latitude of [90, -90, 89.9, -89.9]) {
      const year = solarYear({ latitude, longitude: 10 }, 2026, 'UTC');
      for (let i = 0; i < year.days; i++) {
        if (year.sunriseState[i] === YEAR_STATE.time) expect(Number.isFinite(year.sunrise[i])).toBe(true);
        else expect(Number.isNaN(year.sunrise[i])).toBe(true);
        expect(Number.isFinite(year.dayLength[i])).toBe(true);
        expect(Number.isFinite(year.noon[i])).toBe(true);
      }
      // Midwinter at the pole: dark. Midsummer: light.
      const summer = latitude > 0 ? 171 : 354;
      const winter = latitude > 0 ? 354 : 171;
      expect(year.dayLength[summer]).toBeGreaterThan(80000);
      expect(year.dayLength[winter]).toBe(0);
    }
  });
});

describe('southern hemisphere and tropics', () => {
  it('points the Sun north at noon in Sydney in December and has the longest day', () => {
    const december = dailyEvents(sydney, date(2026, 12, 21), 'Australia/Sydney');
    const june = dailyEvents(sydney, date(2026, 6, 21), 'Australia/Sydney');
    const noon = sunPosition(december.solarNoon, sydney);
    expect(Math.min(noon.azimuth, 360 - noon.azimuth)).toBeLessThan(1);
    expect(noon.elevation).toBeCloseTo(90 - 33.8688 + 23.44, 1);
    expect(december.dayLengthSeconds - june.dayLengthSeconds).toBeGreaterThan(4 * 3600);
    expect(sunPosition(june.solarNoon, sydney).elevation).toBeCloseTo(90 - 33.8688 - 23.44, 1);
    // Southern summer: the Sun rises south of east (azimuth about 119 degrees).
    const rise = sunPosition(timeOf(december, 'sunrise'), sydney);
    expect(rise.azimuth).toBeGreaterThan(115);
    expect(rise.azimuth).toBeLessThan(123);
    // The morning golden hour starts before the sunrise and ends after it.
    expect(timeOf(december, 'blueHourMorningEnd')).toBeLessThan(timeOf(december, 'sunrise'));
    expect(timeOf(december, 'goldenHourMorningEnd')).toBeGreaterThan(timeOf(december, 'sunrise'));
  });

  it('has the seasons reversed in Ushuaia', () => {
    const december = dailyEvents(ushuaia, date(2026, 12, 21), 'America/Argentina/Ushuaia');
    const june = dailyEvents(ushuaia, date(2026, 6, 21), 'America/Argentina/Ushuaia');
    expect(december.dayLengthSeconds / 3600).toBeGreaterThan(17);
    expect(june.dayLengthSeconds / 3600).toBeLessThan(7.5);
    const noon = sunPosition(june.solarNoon, ushuaia);
    expect(Math.min(noon.azimuth, 360 - noon.azimuth)).toBeLessThan(1);
  });

  it('puts the Sun overhead at the equator on the equinox and flips azimuth in the tropics', () => {
    const quito = { latitude: -0.1807, longitude: -78.4678 };
    const equinox = dailyEvents(quito, date(2026, 3, 20), 'America/Guayaquil');
    expect(sunPosition(equinox.solarNoon, quito).elevation).toBeGreaterThan(88);
    const singapore = { latitude: 1.3521, longitude: 103.8198 };
    const june = dailyEvents(singapore, date(2026, 6, 21), 'Asia/Singapore');
    const december = dailyEvents(singapore, date(2026, 12, 21), 'Asia/Singapore');
    expect(sunPosition(june.solarNoon, singapore).azimuth).toSatisfy((a: number) => a < 5 || a > 355);
    expect(sunPosition(december.solarNoon, singapore).azimuth).toBeCloseTo(180, 0);
  });
});

describe('degenerate coordinates', () => {
  const instant = Date.UTC(2026, 5, 21, 9, 30);

  it('defines the azimuth at the poles without NaN', () => {
    for (const latitude of [90, -90]) {
      for (const hour of [0, 6, 12, 18]) {
        const p = sunPosition(Date.UTC(2026, 2, 20, hour), { latitude, longitude: 0 });
        for (const value of Object.values(p)) expect(Number.isFinite(value)).toBe(true);
        expect(p.azimuth).toBeGreaterThanOrEqual(0);
        expect(p.azimuth).toBeLessThan(360);
      }
    }
    // North pole: the Sun at the solstice is 23.4 degrees up whatever the time.
    expect(sunPosition(instant, { latitude: 90, longitude: 0 }).elevation).toBeCloseTo(23.43, 1);
    expect(sunPosition(instant, { latitude: -90, longitude: 0 }).elevation).toBeCloseTo(-23.43, 1);
  });

  it('is continuous when approaching the pole', () => {
    const near = sunPosition(instant, { latitude: 89.9999, longitude: 30 });
    const pole = sunPosition(instant, { latitude: 90, longitude: 30 });
    let da = Math.abs(near.azimuth - pole.azimuth);
    if (da > 180) da = 360 - da;
    expect(da).toBeLessThan(0.1);
  });

  it('normalises longitudes and treats +-180 as the same meridian', () => {
    const a = sunPosition(instant, { latitude: 10, longitude: 180 });
    const b = sunPosition(instant, { latitude: 10, longitude: -180 });
    const c = sunPosition(instant, { latitude: 10, longitude: 540 });
    const d = sunPosition(instant, { latitude: 10, longitude: -540 });
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(d).toEqual(a);
    expect(sunPosition(instant, { latitude: 10, longitude: 370 })).toEqual(
      sunPosition(instant, { latitude: 10, longitude: 10 }),
    );
  });

  it('clamps latitude, defaults elevation and rejects non-finite input', () => {
    expect(sunPosition(instant, { latitude: 95, longitude: 0 })).toEqual(
      sunPosition(instant, { latitude: 90, longitude: 0 }),
    );
    expect(sunPosition(instant, { latitude: 10, longitude: 5, elevation: undefined })).toEqual(
      sunPosition(instant, { latitude: 10, longitude: 5, elevation: 0 }),
    );
    expect(() => sunPosition(instant, { latitude: NaN, longitude: 0 })).toThrow(RangeError);
    expect(() => dailyEvents({ latitude: 0, longitude: Infinity }, date(2026, 1, 1), 'UTC')).toThrow(RangeError);
  });

  it('works on the date line, the leap day and extreme UTC offsets', () => {
    for (const [zone, longitude] of [
      ['Pacific/Kiritimati', -157.4],
      ['Pacific/Apia', -171.8],
      ['Pacific/Fiji', 178.4],
      ['Asia/Anadyr', 177.5],
      ['Etc/GMT-12', 180],
      ['Etc/GMT+12', -180],
    ] as const) {
      for (const d of [date(2024, 2, 29), date(2026, 12, 31), date(2100, 3, 1)]) {
        const day = dailyEvents({ latitude: 20, longitude }, d, zone);
        expect(day.events.sunrise.kind, `${zone} ${d.year}`).toBe('time');
        expect(day.events.sunset.kind).toBe('time');
        expect(day.dayLengthSeconds).toBeGreaterThan(9 * 3600);
        expect(day.solarNoon).toBeGreaterThan(day.previousSolarMidnight);
      }
    }
  });
});

describe('purity', () => {
  it('is deterministic', () => {
    const run = () => [
      dailyEvents(tromso, date(2026, 5, 20), 'Europe/Oslo'),
      dailyEvents(sydney, date(2026, 10, 4), 'Australia/Sydney'),
      sunPosition(Date.UTC(2026, 0, 1), sydney),
    ];
    expect(run()).toEqual(run());
  });

  it('never reads the clock or the network', () => {
    const now = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now called');
    });
    const fetchSpy = vi.fn(() => {
      throw new Error('network');
    });
    vi.stubGlobal('fetch', fetchSpy);
    expect(() => {
      dailyEvents(london, date(2026, 6, 21), 'Europe/London');
      solarYear(london, 2026, 'Europe/London');
      sunPosition(Date.UTC(2026, 0, 1), london);
    }).not.toThrow();
    expect(now).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
