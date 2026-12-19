import type { EclipseRecord } from '../data/eclipses';
import type { Place } from '../engine';

/** Eclipse kind seen from a place (geometry only: the Sun may be below the horizon). */
export type EclipseKind = 'none' | 'partial' | 'total' | 'annular';

/** Kinds of contact, in chronological order. `max` is the instant of greatest eclipse at the place. */
export type ContactType = 'c1' | 'c2' | 'max' | 'c3' | 'c4';

/** Sun position at an instant, as defined by the solar engine. */
export interface SunSky {
  /** Azimuth in degrees clockwise from true north, [0, 360). */
  azimuth: number;
  /** Geometric elevation of the Sun's centre in degrees (topocentric, no refraction). */
  elevation: number;
  /** Elevation including standard atmospheric refraction, in degrees. */
  apparentElevation: number;
}

/** One contact (or the maximum) of the eclipse at a place. */
export interface Contact {
  /** Epoch milliseconds (UT). */
  time: number;
  /**
   * True when the contact falls outside the validity window of the polynomials (3 hours either side of the reference
   * time) and was found by extrapolating them for up to one more hour: it is less accurate (see the fixtures).
   */
  extrapolated: boolean;
  /** True when even the extrapolation does not reach the contact: `time` is the end of the search, not a contact. */
  clamped: boolean;
  sun: SunSky;
  /** True when the Sun is above the horizon (standard sunrise/sunset elevation, lowered by the horizon dip). */
  sunUp: boolean;
  /**
   * Position angle in degrees, [0, 360), measured on the sky from celestial north towards east (anticlockwise as seen
   * by the observer, with north up). At C1 and C4 it is the point of the Sun's limb touched by the Moon, at C2 and C3
   * the point where the limbs touch internally, at the maximum the direction of the Moon's centre from the Sun's centre.
   */
  positionAngle: number;
  /** Same point as `positionAngle`, measured from the zenith point of the Sun's limb in the same sense. */
  vertexAngle: number;
}

/** Options of {@link localCircumstances}. */
export interface CircumstancesOptions {
  /** Delta T (TT - UT) in seconds; default from the solar engine at the date of the eclipse. */
  deltaT?: number;
}

/** Local circumstances of one eclipse for one place. Contacts are `null` when they do not exist at the place. */
export interface EclipseCircumstances {
  /** Place with the longitude normalised to [-180, 180). */
  place: Required<Place>;
  /** Delta T in seconds used for the computation. */
  deltaT: number;
  /** Estimated timing uncertainty in seconds, see {@link timingUncertaintySeconds}. */
  uncertaintySeconds: number;
  /** Kind of eclipse seen at the place; `total` or `annular` only inside the central path. */
  kind: EclipseKind;
  /** True when the Sun is above the horizon at some time between the first and the last contact. */
  visible: boolean;
  /** First penumbral contact (start of the partial phase). */
  c1: Contact | null;
  /** Start of the total or annular phase. */
  c2: Contact | null;
  /** Greatest eclipse: instant of minimum distance between the Sun's and the Moon's centres. */
  max: Contact | null;
  /** End of the total or annular phase. */
  c3: Contact | null;
  /** Last penumbral contact (end of the partial phase). */
  c4: Contact | null;
  /**
   * Magnitude at the maximum, NASA/USNO local definition: (penumbral radius - distance) / (penumbral + umbral radius),
   * the fraction of the Sun's diameter covered, above 1 for a total eclipse. On the centre line it is (1 + r) / 2 for the
   * Moon-to-Sun diameter ratio r, which is what the catalog lists as the magnitude of the eclipse. 0 when `kind` is none.
   */
  magnitude: number;
  /** Fraction of the Sun's disc area covered at the maximum, in [0, 1]. */
  obscuration: number;
  /** Duration in seconds of the partial phase (C1 to C4). */
  partialDuration: number;
  /** Duration in seconds of the total or annular phase (C2 to C3); 0 when there is none. */
  centralDuration: number;
  /** Sun crossing the horizon upwards between C1 and C4 (epoch ms), if any: the eclipse is in progress at sunrise. */
  sunrise: number | null;
  /** Sun crossing the horizon downwards between C1 and C4 (epoch ms), if any. */
  sunset: number | null;
  /** The eclipse these circumstances belong to. */
  record: EclipseRecord;
}
