import type { EclipseRecord } from '../data/eclipses';
import { HORIZON_ELEVATION, horizonDip } from '../engine';

const DEG = Math.PI / 180;
const MS_PER_HOUR = 3_600_000;
/** WGS84 flattening and equatorial radius in metres. */
const FLATTENING = 1 / 298.257223563;
const EQUATORIAL_RADIUS = 6_378_137;
/**
 * Earth's sidereal rotation per second of time, in degrees (15.04107 degrees per hour / 3600). Catalog hour angles
 * refer to ephemeris time, see {@link LocalGeometry}.
 */
export const ROTATION_PER_SECOND = 0.00417807;

/** Sun elevation threshold for "above the horizon" at an observer elevation in metres. */
export function horizonThreshold(elevationMetres: number): number {
  return HORIZON_ELEVATION - horizonDip(elevationMetres);
}

/** Polynomial of any degree in ascending powers (Horner). */
function polynomial(c: readonly number[], t: number): number {
  let r = 0;
  for (let i = c.length - 1; i >= 0; i--) r = r * t + c[i];
  return r;
}

/** Milliseconds (epoch, TT scale as if it were UT) of the reference time `t0` of a record. */
export function recordEpochMs(record: EclipseRecord): number {
  return Date.UTC(record.year, record.month - 1, record.day) + record.t0 * MS_PER_HOUR;
}

/**
 * Magnitude and obscuration from the distance of the centres and the shadow radii in the fundamental plane.
 *
 * Magnitude is the NASA/USNO local-circumstances definition (Meeus chapter 54): (penumbra - distance) / (penumbra +
 * umbra), the fraction of the Sun's diameter covered, above 1 for a total eclipse. At the centre line it is
 * (1 + r) / 2 for a Moon-to-Sun diameter ratio r, so smaller than the catalog's global magnitude of the eclipse,
 * which is r itself. Obscuration is the covered fraction of the Sun's area.
 */
export function coverage(
  distance: number,
  penumbra: number,
  umbra: number,
): { magnitude: number; obscuration: number } {
  // Sun radius s and Moon radius k in the fundamental plane: penumbra = s + k, umbra (signed) = s - k.
  const s = (penumbra + umbra) / 2;
  const k = (penumbra - umbra) / 2;
  if (!(s > 0) || !(k > 0) || distance >= s + k) return { magnitude: 0, obscuration: 0 };
  const magnitude = (s + k - distance) / (2 * s);
  if (distance <= Math.abs(s - k)) return { magnitude, obscuration: k >= s ? 1 : (k * k) / (s * s) };
  // Area of the lens formed by two overlapping discs.
  const a = (distance * distance + s * s - k * k) / (2 * distance * s);
  const b = (distance * distance + k * k - s * s) / (2 * distance * k);
  const lens =
    s * s * Math.acos(Math.max(-1, Math.min(1, a))) +
    k * k * Math.acos(Math.max(-1, Math.min(1, b))) -
    0.5 * Math.sqrt(Math.max(0, (-distance + s + k) * (distance + s - k) * (distance - s + k) * (distance + s + k)));
  return { magnitude, obscuration: Math.max(0, Math.min(1, lens / (Math.PI * s * s))) };
}

/**
 * Besselian geometry of one eclipse seen from one observer (Meeus, "Astronomical Algorithms" chapter 54).
 *
 * Time is `t`, hours of TT since the reference time of the record. After {@link update} the public fields describe
 * the shadow relative to the observer, in Earth equatorial radii: `u`, `v` offsets of the shadow axis (east, north)
 * in the fundamental plane, `distance` between the axis and the observer, `penumbra` and `umbra` the shadow radii at
 * the observer's distance from the fundamental plane (`umbra` negative for a total eclipse).
 *
 * Hour angle of the axis: the catalog `mu` is referred to ephemeris time, i.e. it is the Greenwich hour angle the
 * axis would have if UT were equal to TT. At the instant TT the true sidereal angle is that of UT = TT - deltaT,
 * smaller by deltaT seconds of rotation, hence `H = mu + east longitude - 0.00417807 * deltaT`. The catalog's own
 * assumed Delta T plays no part: it only enters through the least-squares fit of x and y (about 0.5 s).
 */
export class LocalGeometry {
  u = 0;
  v = 0;
  distance = 0;
  penumbra = 0;
  umbra = 0;
  /** Local hour angle of the shadow axis (radians) and its declination (radians). */
  hourAngle = 0;
  declination = 0;

  readonly #record: EclipseRecord;
  readonly #sinPhi: number;
  readonly #cosPhi: number;
  readonly #longitude: number;
  readonly #sinLat: number;
  readonly #cosLat: number;
  readonly #deltaT: number;

  /**
   * @param latitude degrees, geodetic
   * @param longitude degrees, east positive
   * @param elevation metres above the ellipsoid
   * @param deltaT TT - UT in seconds
   */
  constructor(record: EclipseRecord, latitude: number, longitude: number, elevation: number, deltaT: number) {
    this.#record = record;
    this.#deltaT = deltaT;
    this.#longitude = longitude;
    const phi = latitude * DEG;
    this.#sinLat = Math.sin(phi);
    this.#cosLat = Math.cos(phi);
    // Geocentric rho sin(phi') and rho cos(phi') for the WGS84 ellipsoid, in equatorial radii.
    const u = Math.atan((1 - FLATTENING) * Math.tan(phi));
    const h = elevation / EQUATORIAL_RADIUS;
    this.#sinPhi = (1 - FLATTENING) * Math.sin(u) + h * this.#sinLat;
    this.#cosPhi = Math.cos(u) + h * this.#cosLat;
  }

  /** Evaluates the geometry at `t` hours after the reference time. */
  update(t: number): void {
    const r = this.#record;
    const x = polynomial(r.x, t);
    const y = polynomial(r.y, t);
    const d = polynomial(r.d, t) * DEG;
    const h = (polynomial(r.mu, t) + this.#longitude - ROTATION_PER_SECOND * this.#deltaT) * DEG;
    const sinD = Math.sin(d);
    const cosD = Math.cos(d);
    const cosH = Math.cos(h);
    const xi = this.#cosPhi * Math.sin(h);
    const eta = this.#sinPhi * cosD - this.#cosPhi * sinD * cosH;
    const zeta = this.#sinPhi * sinD + this.#cosPhi * cosD * cosH;
    this.u = x - xi;
    this.v = y - eta;
    this.distance = Math.hypot(this.u, this.v);
    this.penumbra = polynomial(r.l1, t) - zeta * r.tanF1;
    this.umbra = polynomial(r.l2, t) - zeta * r.tanF2;
    this.hourAngle = h;
    this.declination = d;
  }

  /** Position angle from north towards east of the Moon's centre as seen from the Sun's centre, and the vertex angle. */
  angles(): { moon: number; moonVertex: number } {
    const moon = Math.atan2(this.u, this.v);
    // Parallactic angle of the Sun, multiplied through by cos(latitude) so that the poles are well defined.
    const parallactic = Math.atan2(
      Math.sin(this.hourAngle) * this.#cosLat,
      this.#sinLat * Math.cos(this.declination) - this.#cosLat * Math.sin(this.declination) * Math.cos(this.hourAngle),
    );
    return { moon, moonVertex: moon - parallactic };
  }
}
