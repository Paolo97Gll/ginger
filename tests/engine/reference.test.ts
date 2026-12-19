import { describe, expect, it } from 'vitest';

import { type CrossingEventType, CROSSINGS, dailyEvents, sunPosition } from '../../src/engine';
import { latitudeBand, parseDate, referenceData } from './fixtures';

/** Key of each threshold in the fixtures. */
const THRESHOLD_KEYS: Record<number, string> = {
  [-0.833]: 'horizon',
  6: 'golden',
  [-8]: 'blue',
  [-4]: 'goldenBlue',
  [-6]: 'civil',
  [-12]: 'nautical',
  [-18]: 'astronomical',
};

/**
 * Tolerance in seconds against Skyfield + JPL DE440, by latitude band. Measured maxima are 0.7 s below 66.5 degrees
 * (the residual is the Delta T forecast in 2100/2200), 3.1 s between 66.5 and 80 degrees and 0.4 s above, where
 * the Sun grazes the horizon and the crossing times are ill-conditioned. The tolerances keep a safety margin.
 */
const TOLERANCE_SECONDS = { low: 2, mid: 2, subpolar: 8, polar: 8 };

function nearest(list: number[], time: number): number {
  return list.reduce((best, t) => (Math.abs(t - time) < Math.abs(best - time) ? t : best), Number.POSITIVE_INFINITY);
}

describe('events against Skyfield', () => {
  it('has the expected coverage', () => {
    expect(referenceData.cases.length).toBeGreaterThan(700);
    expect(referenceData.places.length).toBeGreaterThan(60);
  });

  it('matches every crossing, and every absence, of every case', () => {
    const worst: Record<string, number> = {};
    for (const c of referenceData.cases) {
      const place = referenceData.places[c.place];
      const events = dailyEvents(
        { latitude: place.lat, longitude: place.lon, elevation: place.elevation },
        parseDate(c.date),
        place.zone,
        { elevationCorrection: false },
      );
      const band = latitudeBand(place.lat);
      for (const def of CROSSINGS) {
        const label = `${place.name} ${c.date} ${def.type}`;
        const list = c.crossings[THRESHOLD_KEYS[def.threshold]][def.rising ? 0 : 1];
        const result = events.events[def.type as CrossingEventType];
        if (result.kind === 'time') {
          const error = Math.abs(nearest(list, result.time) - result.time) / 1000;
          worst[band] = Math.max(worst[band] ?? 0, error);
          expect(error, label).toBeLessThanOrEqual(TOLERANCE_SECONDS[band]);
        } else {
          // Absent: the reference has no crossing of that direction in the window searched by the engine.
          const from = def.rising ? events.previousSolarMidnight : events.solarNoon;
          const to = def.rising ? events.solarNoon : events.solarMidnight;
          expect(
            list.filter((t) => t > from && t < to),
            `${label} reported ${result.kind}`,
          ).toEqual([]);
          expect(result.kind, label).not.toBe('none');
        }
      }
      if (c.transits.noon.length > 0) {
        expect(
          Math.abs(nearest(c.transits.noon, events.solarNoon) - events.solarNoon) / 1000,
          `${place.name} ${c.date} noon`,
        ).toBeLessThan(2);
        expect(Math.abs(nearest(c.transits.midnight, events.solarMidnight) - events.solarMidnight) / 1000).toBeLessThan(
          2,
        );
      }
    }
    expect(Object.keys(worst).length).toBe(4);
  });

  it('finds the reference crossing inside the window whenever the engine reports one missing', () => {
    // Complement of the test above: when the reference has a crossing in the window, the engine must have found it.
    for (const c of referenceData.cases) {
      const place = referenceData.places[c.place];
      const events = dailyEvents({ latitude: place.lat, longitude: place.lon }, parseDate(c.date), place.zone, {
        elevationCorrection: false,
      });
      const sunrise = c.crossings.horizon[0].filter((t) => t > events.previousSolarMidnight && t <= events.solarNoon);
      if (sunrise.length > 0) expect(events.events.sunrise.kind, `${place.name} ${c.date}`).toBe('time');
      const sunset = c.crossings.horizon[1].filter((t) => t >= events.solarNoon && t < events.solarMidnight);
      if (sunset.length > 0) expect(events.events.sunset.kind, `${place.name} ${c.date}`).toBe('time');
    }
  });
});

describe('Sun position against Skyfield', () => {
  it('matches elevation, azimuth, declination and right ascension', () => {
    let worstElevation = 0;
    let worstAzimuth = 0;
    for (const c of referenceData.cases) {
      const place = referenceData.places[c.place];
      for (const [time, elevation, apparent, azimuth, declination, rightAscension] of c.positions) {
        const position = sunPosition(time, { latitude: place.lat, longitude: place.lon });
        const label = `${place.name} ${c.date} ${time}`;
        worstElevation = Math.max(worstElevation, Math.abs(position.elevation - elevation));
        expect(position.elevation, label).toBeCloseTo(elevation, 2);
        expect(position.declination, label).toBeCloseTo(declination, 2);
        let ra = position.rightAscension - rightAscension;
        if (ra > 180) ra -= 360;
        if (ra < -180) ra += 360;
        // Beyond 2100 the Delta T forecast of the two libraries differs by minutes: the Sun is where TT says.
        expect(Math.abs(ra), label).toBeLessThan(c.date > '2100' ? 0.02 : 0.005);
        // Refraction is only meaningful above the horizon; Skyfield and the engine use different formulas.
        if (elevation > 0.5) expect(Math.abs(position.apparentElevation - apparent), label).toBeLessThan(0.02);
        // The azimuth is ill-conditioned next to the zenith and undefined at the poles.
        if (azimuth !== null && Math.abs(place.lat) < 89.5 && Math.abs(elevation) < 88) {
          let da = Math.abs(position.azimuth - azimuth);
          if (da > 180) da = 360 - da;
          worstAzimuth = Math.max(worstAzimuth, da);
          expect(da, label).toBeLessThan(0.02);
        }
      }
    }
    expect(worstElevation).toBeLessThan(0.005);
    expect(worstAzimuth).toBeLessThan(0.02);
  });
});

describe('events against Astral (second opinion)', () => {
  it('agrees within Astral accuracy at mid latitudes', () => {
    let compared = 0;
    for (const c of referenceData.cases) {
      if (!c.astral) continue;
      const place = referenceData.places[c.place];
      const events = dailyEvents({ latitude: place.lat, longitude: place.lon }, parseDate(c.date), place.zone, {
        elevationCorrection: false,
      });
      const pairs: [string, number][] = [
        ['sunrise', events.events.sunrise.kind === 'time' ? events.events.sunrise.time : NaN],
        ['sunset', events.events.sunset.kind === 'time' ? events.events.sunset.time : NaN],
        ['noon', events.solarNoon],
      ];
      for (const [name, ours] of pairs) {
        const theirs = c.astral[name] as number | null;
        // Astral anchors the day differently near the date line and returns nothing for absent events.
        if (theirs === null || Number.isNaN(ours) || Math.abs(theirs - ours) > 6 * 3_600_000) continue;
        compared++;
        expect(Math.abs(theirs - ours) / 1000, `${place.name} ${c.date} ${name}`).toBeLessThan(90);
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });
});
