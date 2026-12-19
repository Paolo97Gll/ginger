import type { EclipseRecord } from '../../src/data/eclipses';

/**
 * Hand-entered Besselian elements from the NASA pages (the research report of the project). The values are facts
 * quoted from "Eclipse Predictions by Fred Espenak, NASA's GSFC".
 */

/** 2026 Aug 12 total, per-eclipse page (Delta T 71.4 s). */
export const ECLIPSE_2026: EclipseRecord = {
  year: 2026,
  month: 8,
  day: 12,
  tdGe: 64_000,
  dt: 71.4,
  saros: 126,
  type: 'T',
  gamma: 0.8978,
  magnitude: 1.0386,
  t0: 18,
  x: [0.475593, 0.5189288, -0.0000773, -0.0000088],
  y: [0.771161, -0.2301664, -0.0001245, 0.0000037],
  d: [14.79667, -0.012065, -0.000003],
  mu: [88.74776, 15.003093, 0],
  l1: [0.537954, 0.000094, -0.0000121],
  l2: [-0.008142, 0.0000935, -0.0000121],
  tanF1: 0.0046141,
  tanF2: 0.0045911,
  tmin: -3,
  tmax: 3,
};

/** 2027 Aug 2 total, per-eclipse page. */
export const ECLIPSE_2027: EclipseRecord = {
  year: 2027,
  month: 8,
  day: 2,
  tdGe: 36_420,
  dt: 71.7,
  saros: 136,
  type: 'T',
  gamma: 0.1421,
  magnitude: 1.079,
  t0: 10,
  x: [-0.019645, 0.5447105, -0.0000444, -0.0000091],
  y: [0.160063, -0.2111569, -0.0001217, 0.0000037],
  d: [17.76247, -0.010181, -0.000004],
  mu: [328.42249, 15.002093, 0],
  l1: [0.530596, 0.0000138, -0.0000128],
  l2: [-0.015464, 0.0000137, -0.0000128],
  tanF1: 0.0046064,
  tanF2: 0.0045834,
  tmin: -3,
  tmax: 3,
};

/** 2200 Apr 14 total, NASA CSV (Delta T 442 s). */
export const ECLIPSE_2200: EclipseRecord = {
  year: 2200,
  month: 4,
  day: 14,
  tdGe: 58_100,
  dt: 442,
  saros: 0,
  type: 'T',
  gamma: 0.5847,
  magnitude: 1.01646,
  t0: 16,
  x: [-0.070228, 0.5351972, 0.0000053, -0.00000791],
  y: [0.5879, 0.1521348, -0.0000932, -0.00000216],
  d: [9.51628, 0.014613, -0.000002],
  mu: [59.9222, 15.0038, 0],
  l1: [0.545488, 0.0001073, -0.0000118],
  l2: [-0.000646, 0.0001067, -0.0000117],
  tanF1: 0.0046658,
  tanF2: 0.0046425,
  tmin: -3,
  tmax: 3,
};

/**
 * Geodetic place (sea level) under the shadow axis at the greatest eclipse of a record: the axis pierces the Earth at
 * (x, y) of the fundamental plane. The time of closest approach is found by Newton iterations (second-order approximation of the derivative).
 */
export function greatestEclipsePlace(record: EclipseRecord, deltaT: number): { latitude: number; longitude: number } {
  const DEG = Math.PI / 180;
  const poly = (c: number[], t: number): number => c.reduce((s, ci, i) => s + ci * t ** i, 0);
  const slope = (c: number[], t: number): number => c.reduce((s, ci, i) => (i ? s + i * ci * t ** (i - 1) : s), 0);
  // Newton iterations on the derivative of x^2 + y^2 (closest approach of the axis to the Earth's centre).
  let t = 0;
  for (let i = 0; i < 6; i++) {
    const f = poly(record.x, t) * slope(record.x, t) + poly(record.y, t) * slope(record.y, t);
    const df =
      slope(record.x, t) ** 2 +
      slope(record.y, t) ** 2 +
      poly(record.x, t) * 2 * record.x[2] +
      poly(record.y, t) * 2 * record.y[2];
    t -= f / df;
  }
  const x = poly(record.x, t);
  const y = poly(record.y, t);
  const d = poly(record.d, t) * DEG;
  const mu = poly(record.mu, t);
  const z = Math.sqrt(1 - x * x - y * y);
  const sinLatGeocentric = y * Math.cos(d) + z * Math.sin(d);
  const hourAngle = Math.atan2(x, z * Math.cos(d) - y * Math.sin(d)) / DEG;
  const flattening = 1 / 298.257223563;
  const latitude = Math.atan(Math.tan(Math.asin(sinLatGeocentric)) / (1 - flattening) ** 2) / DEG;
  const longitude = hourAngle - mu + 0.00417807 * deltaT;
  return { latitude, longitude: ((((longitude + 180) % 360) + 360) % 360) - 180 };
}
