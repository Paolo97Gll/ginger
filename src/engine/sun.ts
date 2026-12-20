import { deltaTSeconds } from './deltaT';
import type { Place } from './types';
import { EARTH_DISTANCE, EARTH_LATITUDE, EARTH_LONGITUDE } from './vsop87Earth';

/*
 * Sun position kernel.
 *
 * Algorithm: the geocentric Sun is the Earth's heliocentric position from the truncated VSOP87D theory (Meeus,
 * "Astronomical Algorithms" 2nd ed., chapter 25, high-accuracy method: longitude + 180 degrees, latitude negated),
 * corrected to the FK5 frame, with the nutation of chapter 22 (10 largest IAU 1980 terms), the aberration constant
 * divided by the Earth-Sun distance, and the apparent sidereal time of chapter 12. The Sun is evaluated at TT
 * (UT1 + Delta T); the hour angle uses UT1. Topocentric parallax is applied to the elevation. The epoch
 * milliseconds are treated as UT1 (UTC differs by less than 0.9 s).
 *
 * The low-precision formulas of chapter 25 (the "0.01 degree" ones) were rejected: their error is up to 14 minutes
 * on an equinox. Measured against Skyfield with JPL DE440 over 1900-2200 the apparent longitude is within 1
 * arcsecond, the elevation within 0.001 degrees (see tests/engine).
 */

const MS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JD = 2_440_587.5;
const J2000_JD = 2_451_545;
const DEG = Math.PI / 180;
/** Horizontal parallax of the Sun at 1 AU, in degrees (8.794 arcseconds). */
const PARALLAX_AT_1_AU = 8.794148 / 3600;
/** Constant of aberration at 1 AU, in degrees (20.4898 arcseconds). */
const ABERRATION_AT_1_AU = 20.4898 / 3600;
/** Semi-diameter of the Sun at 1 AU, in degrees (959.63 arcseconds). */
const SEMI_DIAMETER_AT_1_AU = 959.63 / 3600;

/** VSOP87 to FK5 correction of the longitude, in degrees (-0.09033 arcseconds). */
const FK5_CORRECTION = -0.09033 / 3600;

/**
 * Largest terms of the 1980 nutation theory: multipliers of D, M, M', F and Omega, then the coefficients in units of
 * 0.0001 arcsecond of the longitude (constant, per century) and of the obliquity (constant, per century).
 */
// prettier-ignore
const NUTATION = [
  0, 0, 0, 0, 1, -171996, -174.2, 92025, 8.9,
  -2, 0, 0, 2, 2, -13187, -1.6, 5736, -3.1,
  0, 0, 0, 2, 2, -2274, -0.2, 977, -0.5,
  0, 0, 0, 0, 2, 2062, 0.2, -895, 0.5,
  0, 1, 0, 0, 0, 1426, -3.4, 54, -0.1,
  0, 0, 1, 0, 0, 712, 0.1, -7, 0,
  -2, 1, 0, 2, 2, -517, 1.2, 224, -0.6,
  0, 0, 0, 2, 1, -386, -0.4, 200, 0,
  0, 0, 1, 2, 2, -301, 0, 129, -0.1,
  -2, -1, 0, 2, 2, 217, -0.5, -95, 0.3,
];

/** Sum of the VSOP87 series, tau in Julian millennia. */
function vsopSeries(series: readonly (readonly number[])[], tau: number): number {
  let total = 0;
  let power = 1;
  for (const terms of series) {
    let sum = 0;
    for (let i = 0; i < terms.length; i += 3) sum += terms[i] * Math.cos(terms[i + 1] + terms[i + 2] * tau);
    total += sum * power;
    power *= tau;
  }
  return total;
}

/** Indices into the kernel scratch buffer. */
const SIN_DEC = 0;
const COS_DEC = 1;
/** Greenwich apparent sidereal time minus right ascension, in degrees (not normalised). */
const GHA = 2;
const DISTANCE = 3;
const LONGITUDE = 4;
const RIGHT_ASCENSION = 5;
const scratch = new Float64Array(6);

/** Position of the Sun in the local sky. */
export interface SunPosition {
  /** Azimuth in degrees clockwise from true north, in [0, 360). At the poles it is defined by the limit along the meridian of the given longitude. */
  azimuth: number;
  /** Geometric (topocentric, no refraction) elevation of the centre of the Sun, in degrees. */
  elevation: number;
  /** Elevation including standard atmospheric refraction (1010 mbar, 10 C), in degrees. */
  apparentElevation: number;
  /** Apparent declination in degrees. */
  declination: number;
  /** Apparent right ascension in degrees, [0, 360). */
  rightAscension: number;
  /** Local apparent hour angle in degrees, [-180, 180); 0 at solar noon, negative in the morning. */
  hourAngle: number;
  /** Earth-Sun distance in astronomical units. */
  distance: number;
  /** Angular semi-diameter in degrees. */
  semiDiameter: number;
  /** Equation of time in minutes (apparent minus mean solar time). */
  equationOfTime: number;
}

/** Reduces an angle to [0, 360). */
function mod360(x: number): number {
  const r = x % 360;
  return r < 0 ? r + 360 : r;
}

/** Reduces an angle to [-180, 180). */
function wrap180(x: number): number {
  return mod360(x + 180) - 180;
}

/** Normalises a longitude to [-180, 180). */
export function normalizeLongitude(longitude: number): number {
  return wrap180(longitude);
}

/** Throws a RangeError for non-finite coordinates and returns a latitude clamped to [-90, 90]. */
export function checkPlace(place: Place): { latitude: number; longitude: number; elevation: number } {
  const { latitude, longitude } = place;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new RangeError('Latitude and longitude must be finite numbers');
  }
  const elevation = Number.isFinite(place.elevation) ? place.elevation : 0;
  return { latitude: Math.max(-90, Math.min(90, latitude)), longitude: normalizeLongitude(longitude), elevation };
}

/**
 * Fills the scratch buffer with the apparent place of the Sun at an instant. No allocation: this is the hot path
 * of every root finder.
 */
function sunKernel(timeMs: number): void {
  const d = timeMs / MS_PER_DAY + UNIX_EPOCH_JD - J2000_JD;
  const tUT = d / 36525;
  const t = (d + deltaTSeconds(2000 + d / 365.2425) / 86400) / 36525;
  const t2 = t * t;
  const tau = t / 10;

  const distance = vsopSeries(EARTH_DISTANCE, tau);
  const latitude = -vsopSeries(EARTH_LATITUDE, tau);
  const longitude = (vsopSeries(EARTH_LONGITUDE, tau) / DEG + 180) % 360;

  // Nutation in longitude and obliquity (arcseconds -> degrees), ten largest terms of the IAU 1980 theory.
  const dArg = (297.85036 + 445267.11148 * t - 0.0019142 * t2) * DEG;
  const mArg = (357.52772 + 35999.05034 * t - 0.0001603 * t2) * DEG;
  const mmArg = (134.96298 + 477198.867398 * t + 0.0086972 * t2) * DEG;
  const fArg = (93.27191 + 483202.017538 * t - 0.0036825 * t2) * DEG;
  const omArg = (125.04452 - 1934.136261 * t + 0.0020708 * t2) * DEG;
  let nutationLongitude = 0;
  let nutationObliquity = 0;
  for (let i = 0; i < NUTATION.length; i += 9) {
    const arg =
      NUTATION[i] * dArg +
      NUTATION[i + 1] * mArg +
      NUTATION[i + 2] * mmArg +
      NUTATION[i + 3] * fArg +
      NUTATION[i + 4] * omArg;
    nutationLongitude += (NUTATION[i + 5] + NUTATION[i + 6] * t) * Math.sin(arg);
    nutationObliquity += (NUTATION[i + 7] + NUTATION[i + 8] * t) * Math.cos(arg);
  }
  nutationLongitude *= 0.0001 / 3600;
  nutationObliquity *= 0.0001 / 3600;
  const meanObliquity = 23.439291111 - (46.815 * t + 0.00059 * t2 - 0.001813 * t2 * t) / 3600;
  const obliquity = (meanObliquity + nutationObliquity) * DEG;

  const apparentLongitude = (longitude + FK5_CORRECTION + nutationLongitude - ABERRATION_AT_1_AU / distance) * DEG;
  const sinLongitude = Math.sin(apparentLongitude);
  const sinBeta = Math.sin(latitude);
  const cosBeta = Math.cos(latitude);
  const sinDec = sinBeta * Math.cos(obliquity) + cosBeta * Math.sin(obliquity) * sinLongitude;
  const rightAscension =
    Math.atan2(
      sinLongitude * Math.cos(obliquity) - (sinBeta / cosBeta) * Math.sin(obliquity),
      Math.cos(apparentLongitude),
    ) / DEG;

  const gmst = 280.46061837 + 360.98564736629 * d + 0.000387933 * tUT * tUT - (tUT * tUT * tUT) / 38_710_000;
  const gast = gmst + nutationLongitude * Math.cos(obliquity);

  scratch[SIN_DEC] = sinDec;
  scratch[COS_DEC] = Math.sqrt(1 - sinDec * sinDec);
  scratch[GHA] = gast - rightAscension;
  scratch[DISTANCE] = distance;
  scratch[LONGITUDE] = apparentLongitude / DEG;
  scratch[RIGHT_ASCENSION] = rightAscension;
}

/**
 * Geometric topocentric elevation of the Sun's centre in degrees. Allocation-free hot path used by the event
 * solvers.
 *
 * @param sinLat sine of the latitude
 * @param cosLat cosine of the latitude
 * @param longitude longitude in degrees, east positive
 */
export function elevationAt(timeMs: number, sinLat: number, cosLat: number, longitude: number): number {
  sunKernel(timeMs);
  const cosH = Math.cos((scratch[GHA] + longitude) * DEG);
  const sinElevation = sinLat * scratch[SIN_DEC] + cosLat * scratch[COS_DEC] * cosH;
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinElevation))) / DEG;
  return elevation - (PARALLAX_AT_1_AU / scratch[DISTANCE]) * Math.cos(elevation * DEG);
}

/** Local apparent hour angle in degrees, [-180, 180), for a longitude in degrees (east positive). */
export function hourAngleAt(timeMs: number, longitude: number): number {
  sunKernel(timeMs);
  return wrap180(scratch[GHA] + longitude);
}

/** Apparent ecliptic longitude of the Sun in degrees, [0, 360) (used for the equinoxes and solstices). */
export function apparentLongitudeAt(timeMs: number): number {
  sunKernel(timeMs);
  return mod360(scratch[LONGITUDE]);
}

/** Earth-Sun distance in AU (heliocentric radius of the VSOP87D theory). */
export function sunDistanceAt(timeMs: number): number {
  sunKernel(timeMs);
  return scratch[DISTANCE];
}

/**
 * Atmospheric refraction in degrees for a true (geometric) elevation, standard conditions (Saemundsson's formula,
 * 1010 mbar and 10 C). It is smoothly faded to zero between -1.5 and -4.5 degrees, where it has no physical meaning.
 */
export function refraction(trueElevation: number): number {
  if (trueElevation > 89.9) return 0;
  const h = Math.max(trueElevation, -1.5);
  const arcminutes = 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * DEG);
  const fade = trueElevation >= -1.5 ? 1 : Math.max(0, (trueElevation + 4.5) / 3);
  return (arcminutes / 60) * fade;
}

/**
 * Sun position for an instant and a place.
 *
 * Azimuth is clockwise from true north. At exactly +-90 degrees latitude the azimuth is the limit along the
 * meridian of the given longitude (never NaN). Longitudes outside +-180 are normalised.
 *
 * @param timeMs epoch milliseconds (UT)
 */
export function sunPosition(timeMs: number, place: Place): SunPosition {
  const { latitude, longitude } = checkPlace(place);
  sunKernel(timeMs);
  const sinDec = scratch[SIN_DEC];
  const cosDec = scratch[COS_DEC];
  const hourAngle = wrap180(scratch[GHA] + longitude);
  const h = hourAngle * DEG;
  const sinLat = Math.sin(latitude * DEG);
  const cosLat = Math.cos(latitude * DEG);
  const distance = scratch[DISTANCE];

  const sinElevation = sinLat * sinDec + cosLat * cosDec * Math.cos(h);
  const geocentric = Math.asin(Math.max(-1, Math.min(1, sinElevation))) / DEG;
  const elevation = geocentric - (PARALLAX_AT_1_AU / distance) * Math.cos(geocentric * DEG);
  // East and north components of the direction to the Sun; the atan2 form has no singularity at the poles.
  const east = -cosDec * Math.sin(h);
  const north = sinDec * cosLat - cosDec * sinLat * Math.cos(h);
  const azimuth = mod360(Math.atan2(east, north) / DEG);

  const utFraction = (((timeMs / MS_PER_DAY) % 1) + 1) % 1;
  const meanHourAngle = utFraction * 360 + longitude - 180;
  return {
    azimuth: azimuth >= 360 ? 0 : azimuth,
    elevation,
    apparentElevation: elevation + refraction(elevation),
    declination: Math.asin(sinDec) / DEG,
    rightAscension: mod360(scratch[RIGHT_ASCENSION]),
    hourAngle,
    distance,
    semiDiameter: SEMI_DIAMETER_AT_1_AU / distance,
    equationOfTime: 4 * wrap180(hourAngle - meanHourAngle),
  };
}

/** Equation of time in minutes (apparent minus mean solar time) at an instant. */
export function equationOfTime(timeMs: number): number {
  sunKernel(timeMs);
  const utFraction = (((timeMs / MS_PER_DAY) % 1) + 1) % 1;
  // Longitude cancels out: the hour angle and the mean hour angle both contain it.
  return 4 * wrap180(scratch[GHA] - (utFraction * 360 - 180));
}

/** Apparent solar time at an instant and longitude. */
export interface ApparentSolarTime {
  /** Seconds since apparent solar midnight, [0, 86400). */
  secondsOfDay: number;
  /** Equation of time in minutes. */
  equationOfTime: number;
}

/**
 * Apparent (true) solar time of an instant at a longitude: 12:00:00 exactly at the solar transit.
 *
 * @param longitude degrees, east positive
 */
export function apparentSolarTime(timeMs: number, longitude: number): ApparentSolarTime {
  const lon = normalizeLongitude(longitude);
  sunKernel(timeMs);
  const hourAngle = wrap180(scratch[GHA] + lon);
  const utFraction = (((timeMs / MS_PER_DAY) % 1) + 1) % 1;
  const meanHourAngle = utFraction * 360 + lon - 180;
  const secondsOfDay = ((hourAngle + 180) / 360) * 86400;
  return {
    secondsOfDay: secondsOfDay >= 86400 ? 0 : secondsOfDay,
    equationOfTime: 4 * wrap180(hourAngle - meanHourAngle),
  };
}
