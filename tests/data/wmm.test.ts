import { describe, expect, it } from 'vitest';

import { WMM_COEFFICIENTS, WMM_MODEL } from '../../src/data/wmm/coefficients';
import { decimalYear, magneticDeclination, magneticField } from '../../src/data/wmm/wmm';

/**
 * Official NOAA/NCEI WMM2025 test values (WMM2025_TEST_VALUES.txt,
 * https://www.ncei.noaa.gov/sites/default/files/2025-02/WMM2025_TEST_VALUES.txt), columns: decimal year, height above
 * the WGS84 ellipsoid (km), geodetic latitude, longitude, X, Y, Z, H, F (nT), inclination, declination (degrees),
 * declination rate (degrees per year).
 */
const NOAA_VALUES = [
  [2025.0, 0, 80, 0, 6521.6, 145.9, 54791.5, 6523.2, 55178.5, 83.21, 1.28, 0.52],
  [2025.0, 0, 0, 120, 39677.8, -109.6, -10580.2, 39677.9, 41064.3, -14.93, -0.16, -0.03],
  [2025.0, 0, -80, 240, 6117.5, 15751.9, -52022.5, 16898.1, 54698.2, -72.0, 68.78, -0.12],
  [2025.0, 100, 80, 0, 6216.0, 92.4, 52598.8, 6216.7, 52964.9, 83.26, 0.85, 0.52],
  [2025.0, 100, 0, 120, 37688.6, -96.2, -10152.1, 37688.7, 39032.1, -15.08, -0.15, -0.03],
  [2025.0, 100, -80, 240, 5907.6, 14780.3, -49540.7, 15917.1, 52035.0, -72.19, 68.21, -0.11],
  [2027.5, 0, 80, 0, 6500.8, 294.5, 54869.4, 6507.5, 55253.9, 83.24, 2.59, 0.53],
  [2027.5, 0, 0, 120, 39701.6, -167.4, -10381.8, 39702.0, 41036.9, -14.65, -0.24, -0.03],
  [2027.5, 0, -80, 240, 6200.7, 15730.3, -51783.7, 16908.3, 54474.2, -71.92, 68.49, -0.12],
  [2027.5, 100, 80, 0, 6196.7, 233.8, 52670.5, 6201.1, 53034.3, 83.29, 2.16, 0.52],
  [2027.5, 100, 0, 120, 37711.5, -148.7, -9969.8, 37711.8, 39007.4, -14.81, -0.23, -0.03],
  [2027.5, 100, -80, 240, 5984.0, 14760.1, -49317.7, 15927.0, 51825.7, -72.1, 67.93, -0.11],
];

const UTC = (year: number, month: number, day: number, hour = 0) => Date.UTC(year, month - 1, day, hour);

describe('coefficients', () => {
  it('are the WMM2025 set of degree and order 12', () => {
    expect(WMM_MODEL).toBe('WMM-2025');
    expect(WMM_COEFFICIENTS).toHaveLength(90);
    expect(WMM_COEFFICIENTS[0]).toEqual([1, 0, -29351.8, 0, 12, 0]);
    expect(WMM_COEFFICIENTS[89]).toEqual([12, 12, -0.7, 0.2, -0.1, -0.1]);
  });
});

describe('magneticField against the NOAA test values', () => {
  it.each(NOAA_VALUES)('%f, %f km, lat %f, lon %f', (year, km, lat, lon, x, y, z, h, f, incl, decl, declRate) => {
    const field = magneticField(lat, lon, km * 1000, year);
    expect(Math.abs(field.north - x)).toBeLessThanOrEqual(1);
    expect(Math.abs(field.east - y)).toBeLessThanOrEqual(1);
    expect(Math.abs(field.down - z)).toBeLessThanOrEqual(1);
    expect(Math.abs(field.horizontalIntensity - h)).toBeLessThanOrEqual(1);
    expect(Math.abs(field.totalIntensity - f)).toBeLessThanOrEqual(1);
    expect(Math.abs(field.inclination - incl)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(field.declination - decl)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(field.declinationRate - declRate)).toBeLessThanOrEqual(0.01);
  });

  it('reports the largest deviations', () => {
    let angle = 0;
    let intensity = 0;
    for (const [year, km, lat, lon, x, y, z, h, f, incl, decl] of NOAA_VALUES) {
      const field = magneticField(lat, lon, km * 1000, year);
      angle = Math.max(angle, Math.abs(field.inclination - incl), Math.abs(field.declination - decl));
      intensity = Math.max(
        intensity,
        ...[
          field.north - x,
          field.east - y,
          field.down - z,
          field.horizontalIntensity - h,
          field.totalIntensity - f,
        ].map(Math.abs),
      );
    }
    console.log(`WMM max deviation: ${angle.toFixed(4)} deg, ${intensity.toFixed(3)} nT`);
    expect(angle).toBeLessThan(0.01);
    expect(intensity).toBeLessThan(1);
  });
});

describe('dates', () => {
  it('converts epoch milliseconds to decimal years, leap years included', () => {
    expect(decimalYear(UTC(2025, 1, 1))).toBe(2025);
    expect(decimalYear(UTC(2027, 7, 2, 12))).toBeCloseTo(2027.5, 10);
    expect(decimalYear(UTC(2028, 7, 1))).toBeCloseTo(2028 + 182 / 366, 10);
    expect(decimalYear(UTC(2028, 12, 31, 23))).toBeLessThan(2029);
    expect(decimalYear(UTC(2029, 1, 1) - 1)).toBeLessThan(2029);
    expect(decimalYear(UTC(2029, 1, 1))).toBe(2029);
  });

  it('accepts a decimal year or epoch milliseconds', () => {
    const fromYear = magneticField(45, 9, 0, 2027.5);
    const fromEpoch = magneticField(45, 9, 0, UTC(2027, 7, 2, 12));
    expect(fromEpoch.declination).toBeCloseTo(fromYear.declination, 8);
    expect(fromEpoch.totalIntensity).toBeCloseTo(fromYear.totalIntensity, 6);
  });

  it('reads the epoch 0 (1 Jan 1970) as a date, not as the year 0', () => {
    const atEpoch = magneticDeclination(45, 9, 0);
    expect(atEpoch.degrees).toBeCloseTo(magneticField(45, 9, 0, 1970).declination, 8);
    expect(atEpoch.outOfRange).toBe(true);
  });

  it('follows the secular variation (Milan drifts east)', () => {
    const d2025 = magneticDeclination(45.4642, 9.19, UTC(2025, 1, 1)).degrees;
    const d2030 = magneticDeclination(45.4642, 9.19, UTC(2029, 12, 31)).degrees;
    expect(d2030).toBeGreaterThan(d2025 + 0.5);
  });

  it('flags dates outside 2025.0 to 2030.0', () => {
    expect(magneticDeclination(45, 9, UTC(2024, 6, 1)).outOfRange).toBe(true);
    expect(magneticDeclination(45, 9, UTC(2024, 12, 31, 23)).outOfRange).toBe(true);
    expect(magneticDeclination(45, 9, UTC(2025, 1, 1)).outOfRange).toBe(false);
    expect(magneticDeclination(45, 9, UTC(2027, 6, 15)).outOfRange).toBe(false);
    expect(magneticDeclination(45, 9, UTC(2029, 12, 31)).outOfRange).toBe(false);
    expect(magneticDeclination(45, 9, UTC(2030, 1, 1)).outOfRange).toBe(true);
    expect(magneticDeclination(45, 9, UTC(2031, 1, 1)).outOfRange).toBe(true);
  });

  it('still extrapolates outside the validity without NaN', () => {
    for (const epoch of [UTC(2024, 1, 1), UTC(2031, 1, 1), UTC(2040, 1, 1)]) {
      const result = magneticDeclination(45, 9, epoch);
      expect(Number.isFinite(result.degrees)).toBe(true);
      expect(Math.abs(result.degrees)).toBeLessThan(15);
    }
  });
});

describe('magneticDeclination', () => {
  const epoch = UTC(2026, 6, 1);

  it.each([
    ['Milan', 45.4642, 9.19, 3.7],
    ['Rome', 41.9, 12.5, 3.9],
    ['Sydney', -33.87, 151.21, 12.8],
    ['Seattle', 47.6, -122.3, 14.9],
    ['Buenos Aires', -34.6, -58.4, -10.2],
    ['Cape Town', -33.9, 18.4, -26.7],
    ['Tokyo', 35.7, 139.7, -7.9],
    ['Reykjavik', 64.15, -21.9, -11.1],
  ])('is close to the known value in %s (both hemispheres)', (_label, lat, lon, approx) => {
    const result = magneticDeclination(lat, lon, epoch);
    expect(Math.abs(result.degrees - approx)).toBeLessThan(0.5);
    expect(result.reliable).toBe(true);
    expect(result.outOfRange).toBe(false);
  });

  it('reads the same on both sides of the antimeridian', () => {
    const east = magneticDeclination(-17.7, 180, epoch).degrees;
    expect(magneticDeclination(-17.7, -180, epoch).degrees).toBeCloseTo(east, 8);
    expect(magneticDeclination(-17.7, 540, epoch).degrees).toBeCloseTo(east, 8);
    expect(magneticDeclination(-17.7, 190, epoch).degrees).toBeCloseTo(
      magneticDeclination(-17.7, -170, epoch).degrees,
      8,
    );
    const near = [
      magneticDeclination(-17.7, 179.99, epoch).degrees,
      magneticDeclination(-17.7, -179.99, epoch).degrees,
    ];
    expect(Math.abs(near[0] - near[1])).toBeLessThan(0.05);
  });

  it('changes little with altitude and uses the field decay', () => {
    const ground = magneticField(45, 9, 0, 2026);
    const cruise = magneticField(45, 9, 10000, 2026);
    expect(Math.abs(cruise.declination - ground.declination)).toBeLessThan(0.1);
    expect(cruise.totalIntensity).toBeLessThan(ground.totalIntensity);
    expect(ground.totalIntensity - cruise.totalIntensity).toBeGreaterThan(150);
    const mountain = magneticDeclination(45, 9, epoch, 4000).degrees - magneticDeclination(45, 9, epoch, 0).degrees;
    expect(Math.abs(mountain)).toBeLessThan(0.01);
  });

  it('is finite and flagged at the geographic poles', () => {
    for (const [lat, lon] of [
      [90, 0],
      [90, 123.4],
      [-90, 0],
      [-90, -57],
      [89.999999, 10],
      [-89.9999999, 10],
    ]) {
      const result = magneticDeclination(lat, lon, epoch);
      expect(Number.isFinite(result.degrees)).toBe(true);
      expect(result.reliable).toBe(false);
      const field = magneticField(lat, lon, 0, 2026);
      for (const value of Object.values(field)) expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('is continuous up to the pole', () => {
    const exact = magneticField(90, 30, 0, 2026);
    const near = magneticField(89.99999, 30, 0, 2026);
    expect(Math.abs(exact.north - near.north)).toBeLessThan(1);
    expect(Math.abs(exact.east - near.east)).toBeLessThan(1);
    expect(Math.abs(exact.down - near.down)).toBeLessThan(1);
  });

  it('flags the blackout zone near the magnetic poles', () => {
    const northDipPole = magneticDeclination(85.5, 135.5, epoch);
    expect(northDipPole.reliable).toBe(false);
    expect(northDipPole.caution).toBe(true);
    expect(Number.isFinite(northDipPole.degrees)).toBe(true);
    const southDipPole = magneticDeclination(-64, 135, epoch);
    expect(southDipPole.reliable).toBe(false);
    const cautionZone = magneticDeclination(-69, 135, epoch);
    expect(cautionZone.reliable).toBe(true);
    expect(cautionZone.caution).toBe(true);
    expect(magneticDeclination(45, 9, epoch).caution).toBe(false);
  });

  it('keeps the result within (-180, 180] and rejects invalid input', () => {
    for (let lat = -90; lat <= 90; lat += 15) {
      for (let lon = -180; lon <= 180; lon += 30) {
        const { degrees } = magneticDeclination(lat, lon, epoch);
        expect(degrees).toBeGreaterThan(-180);
        expect(degrees).toBeLessThanOrEqual(180);
      }
    }
    expect(magneticDeclination(100, 0, epoch).degrees).toBeCloseTo(magneticDeclination(90, 0, epoch).degrees, 8);
    expect(() => magneticDeclination(Number.NaN, 0, epoch)).toThrow(RangeError);
    expect(() => magneticDeclination(0, 0, Number.NaN)).toThrow(RangeError);
    expect(() => magneticField(0, Infinity, 0, 2026)).toThrow(RangeError);
  });

  it('is fast', () => {
    const start = performance.now();
    for (let i = 0; i < 5000; i++) magneticDeclination((i % 170) - 85, (i * 7) % 360, epoch + i * 1000);
    const perCall = (performance.now() - start) / 5000;
    console.log(`magneticDeclination: ${(perCall * 1000).toFixed(1)} us per call`);
    expect(perCall).toBeLessThan(1);
  });
});
