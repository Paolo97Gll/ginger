import { WMM_COEFFICIENTS, WMM_EPOCH } from './coefficients';

/** Magnetic field elements at a point; angles in degrees, intensities in nT. */
export interface MagneticField {
  /** Declination (true heading minus magnetic heading), positive towards the east. */
  declination: number;
  /** Inclination (dip), positive downwards. */
  inclination: number;
  horizontalIntensity: number;
  totalIntensity: number;
  /** Northward component. */
  north: number;
  /** Eastward component. */
  east: number;
  /** Downward component. */
  down: number;
  /** Annual change of the declination in degrees per year. */
  declinationRate: number;
}

/** Local magnetic declination with its reliability flags. */
export interface MagneticDeclination {
  /** Declination in degrees, positive east, in (-180, 180]; never NaN. */
  degrees: number;
  /** False in the blackout zone (horizontal intensity below 2000 nT) and within about a kilometre of the poles. */
  reliable: boolean;
  /** True when the horizontal intensity is below 6000 nT: the compass direction is poorly defined. */
  caution: boolean;
  /** True when the date is outside the model validity (2025.0 to 2030.0): the result is extrapolated. */
  outOfRange: boolean;
}

/** WMM validity: five years from the epoch. */
export const WMM_VALID_UNTIL = WMM_EPOCH + 5;

const DEGREE = 12;
/** Semi-major axis (km) and flattening of the WGS84 ellipsoid. */
const WGS84_A = 6378.137;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
/** Geomagnetic reference radius (km). */
const REFERENCE_RADIUS = 6371.2;
const RAD = Math.PI / 180;
/** Nearest the geocentric latitude may get to a pole, so that the division by cos(latitude) stays finite. */
const POLE_MARGIN = 1e-9;
const BLACKOUT_NT = 2000;
const CAUTION_NT = 6000;
const POLE_LATITUDE = 89.99;
/** Values below this are decimal years, above are epoch milliseconds. */
const MAX_DECIMAL_YEAR = 10000;

const TERMS = ((DEGREE + 1) * (DEGREE + 2)) / 2;
const G = new Float64Array(TERMS);
const H = new Float64Array(TERMS);
const GDOT = new Float64Array(TERMS);
const HDOT = new Float64Array(TERMS);
for (const [n, m, g, h, gdot, hdot] of WMM_COEFFICIENTS) {
  const k = (n * (n + 1)) / 2 + m;
  G[k] = g;
  H[k] = h;
  GDOT[k] = gdot;
  HDOT[k] = hdot;
}

/** Schmidt semi-normalisation factors, independent of the point. */
const SCHMIDT = new Float64Array(TERMS);
SCHMIDT[0] = 1;
for (let n = 1; n <= DEGREE; n++) {
  const k = (n * (n + 1)) / 2;
  SCHMIDT[k] = (SCHMIDT[(n * (n - 1)) / 2] * (2 * n - 1)) / n;
  for (let m = 1; m <= n; m++) {
    SCHMIDT[k + m] = SCHMIDT[k + m - 1] * Math.sqrt(((n - m + 1) * (m === 1 ? 2 : 1)) / (n + m));
  }
}

/** Scratch buffers: the model is evaluated synchronously, so they can be shared. */
const P = new Float64Array(TERMS);
const DP = new Float64Array(TERMS);

/**
 * Fills `P` with the Schmidt semi-normalised associated Legendre functions of sin(phi) and `DP` with their
 * derivatives with respect to the geocentric latitude phi.
 */
function legendre(sinPhi: number, cosPhi: number): void {
  P[0] = 1;
  DP[0] = 0;
  for (let n = 1; n <= DEGREE; n++) {
    for (let m = 0; m <= n; m++) {
      const k = (n * (n + 1)) / 2 + m;
      const a = k - n; // (n - 1, m)
      const b = ((n - 2) * (n - 1)) / 2 + m; // (n - 2, m)
      // The recurrences derive with respect to the colatitude; the sign is flipped below.
      if (n === m) {
        P[k] = cosPhi * P[a - 1];
        DP[k] = cosPhi * DP[a - 1] + sinPhi * P[a - 1];
      } else if (m > n - 2) {
        P[k] = sinPhi * P[a];
        DP[k] = sinPhi * DP[a] - cosPhi * P[a];
      } else {
        const c = ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3));
        P[k] = sinPhi * P[a] - c * P[b];
        DP[k] = sinPhi * DP[a] - cosPhi * P[a] - c * DP[b];
      }
    }
  }
  for (let k = 1; k < TERMS; k++) {
    P[k] *= SCHMIDT[k];
    DP[k] *= -SCHMIDT[k];
  }
}

/** Decimal year (e.g. 2027.5) of an epoch in milliseconds, honouring leap years. */
export function decimalYear(epochMs: number): number {
  const year = new Date(epochMs).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return year + (epochMs - start) / (end - start);
}

/** Wraps an angle in degrees into (-180, 180]. */
function wrapDegrees(angle: number): number {
  return 180 - ((((180 - angle) % 360) + 360) % 360);
}

/**
 * Evaluates the World Magnetic Model WMM2025 (spherical harmonics of degree and order 12 with secular variation).
 * `time` is a decimal year when below 10000, otherwise an epoch in milliseconds. `altitudeMetres` is the height above
 * the WGS84 ellipsoid (mean sea level differs by less than 110 m, worth under 0.01 degrees of declination).
 * Outside 2025.0 to 2030.0 the secular variation is extrapolated linearly. Latitude is clamped to ±90; a non-finite
 * argument throws a RangeError. The result is never NaN, also exactly at the geographic poles.
 */
export function magneticField(lat: number, lon: number, altitudeMetres: number, time: number): MagneticField {
  if (![lat, lon, altitudeMetres, time].every(Number.isFinite)) throw new RangeError('Invalid magnetic field input');
  const year = Math.abs(time) < MAX_DECIMAL_YEAR ? time : decimalYear(time);
  const dt = year - WMM_EPOCH;
  const phi = Math.max(-90, Math.min(90, lat)) * RAD;
  const lambda = lon * RAD;

  // Geodetic to geocentric spherical coordinates.
  const sinGeodetic = Math.sin(phi);
  const cosGeodetic = Math.cos(phi);
  const radiusOfCurvature = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinGeodetic * sinGeodetic);
  const p = (radiusOfCurvature + altitudeMetres / 1000) * cosGeodetic;
  const z = (radiusOfCurvature * (1 - WGS84_E2) + altitudeMetres / 1000) * sinGeodetic;
  const r = Math.hypot(p, z);
  const limit = Math.PI / 2 - POLE_MARGIN;
  const phiGeocentric = Math.max(-limit, Math.min(limit, Math.asin(z / r)));
  const sinPhi = Math.sin(phiGeocentric);
  const cosPhi = Math.cos(phiGeocentric);
  legendre(sinPhi, cosPhi);

  let bx = 0;
  let by = 0;
  let bz = 0;
  let dbx = 0;
  let dby = 0;
  let dbz = 0;
  const ratio = REFERENCE_RADIUS / r;
  let factor = ratio * ratio;
  for (let n = 1; n <= DEGREE; n++) {
    factor *= ratio; // (a / r)^(n + 2)
    for (let m = 0; m <= n; m++) {
      const k = (n * (n + 1)) / 2 + m;
      const g = G[k] + dt * GDOT[k];
      const h = H[k] + dt * HDOT[k];
      const cos = Math.cos(m * lambda);
      const sin = Math.sin(m * lambda);
      const c = g * cos + h * sin;
      bx -= factor * c * DP[k];
      by += (factor * m * (g * sin - h * cos) * P[k]) / cosPhi;
      bz -= factor * (n + 1) * c * P[k];
      // Rate of change per year (same synthesis with the secular variation coefficients).
      const cDot = GDOT[k] * cos + HDOT[k] * sin;
      dbx -= factor * cDot * DP[k];
      dby += (factor * m * (GDOT[k] * sin - HDOT[k] * cos) * P[k]) / cosPhi;
      dbz -= factor * (n + 1) * cDot * P[k];
    }
  }

  // Rotate from geocentric to geodetic components.
  const delta = phiGeocentric - phi;
  const x = bx * Math.cos(delta) - bz * Math.sin(delta);
  const y = by;
  const zDown = bx * Math.sin(delta) + bz * Math.cos(delta);
  const xDot = dbx * Math.cos(delta) - dbz * Math.sin(delta);
  const horizontalIntensity = Math.hypot(x, y);
  const declinationRate =
    horizontalIntensity > 0 ? (x * dby - y * xDot) / (horizontalIntensity * horizontalIntensity) / RAD : 0;
  return {
    declination: Math.atan2(y, x) / RAD,
    inclination: Math.atan2(zDown, horizontalIntensity) / RAD,
    horizontalIntensity,
    totalIntensity: Math.hypot(horizontalIntensity, zDown),
    north: x,
    east: y,
    down: zDown,
    declinationRate,
  };
}

/**
 * Local magnetic declination (degrees, positive east) for a point and an instant. Flags tell when the value must not
 * be trusted: blackout zone and poles (`reliable`), weak horizontal field (`caution`), date outside the model
 * validity (`outOfRange`). `altitudeMetres` is optional and has a negligible effect.
 */
export function magneticDeclination(
  lat: number,
  lon: number,
  epochMs: number,
  altitudeMetres = 0,
): MagneticDeclination {
  // Pass the decimal year: an epoch within 10 s of 1970 would otherwise be read as a year.
  const year = decimalYear(epochMs);
  const field = magneticField(lat, lon, altitudeMetres, year);
  const degrees = Number.isFinite(field.declination) ? wrapDegrees(field.declination) : 0;
  return {
    degrees,
    reliable: field.horizontalIntensity >= BLACKOUT_NT && Math.abs(lat) < POLE_LATITUDE,
    caution: field.horizontalIntensity < CAUTION_NT,
    outOfRange: year < WMM_EPOCH || year >= WMM_VALID_UNTIL,
  };
}
