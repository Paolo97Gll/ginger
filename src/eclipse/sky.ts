import { sunPosition } from '../engine';
import { coverage, horizonThreshold, LocalGeometry, recordEpochMs } from './geometry';
import type { EclipseCircumstances, SunSky } from './types';

const MS_PER_HOUR = 3_600_000;

/** Apparent configuration of the Sun and the Moon seen from the place of an eclipse at one instant. */
export interface EclipseSky {
  /** Epoch milliseconds actually used: the requested instant clamped to the C1 to C4 interval. */
  time: number;
  sun: SunSky;
  /** True when the Sun is above the horizon (same definition as {@link Contact.sunUp}). */
  sunUp: boolean;
  /** Angular radius of the Sun in degrees. */
  sunRadius: number;
  /** Angular radius of the Moon in degrees (the Sun's, times the Moon-to-Sun radius ratio of the shadow geometry). */
  moonRadius: number;
  /** Distance of the Moon's centre from the Sun's centre, in Sun radii. */
  separation: number;
  /**
   * Direction of the Moon's centre from the Sun's centre in degrees, [0, 360), measured from celestial north towards
   * east (anticlockwise with north up).
   */
  positionAngle: number;
  /**
   * Same direction measured from the zenith in the same sense: in the horizon frame (zenith up) the Moon's centre lies
   * at `separation * (-sin V, cos V)` Sun radii to the (right, up) of the Sun's centre.
   */
  vertexAngle: number;
  /** Magnitude and obscuration at the instant, as in {@link eclipseStateAt}; 0 when the discs do not overlap. */
  magnitude: number;
  obscuration: number;
}

/** Degrees in [0, 360) from radians. */
function degrees360(radians: number): number {
  const d = ((radians * 180) / Math.PI) % 360;
  const r = d < 0 ? d + 360 : d;
  return r >= 360 ? 0 : r;
}

/**
 * The sky seen from the place at `timeMs`, clamped to C1 to C4; `null` when the eclipse is not seen at the place.
 * The Sun's and the Moon's radii come from the same shadow geometry as the magnitude, so that the drawn overlap
 * reproduces it.
 */
export function eclipseSkyAt(circumstances: EclipseCircumstances, timeMs: number): EclipseSky | null {
  const { c1, c4, place, record } = circumstances;
  if (circumstances.kind === 'none' || !c1 || !c4) return null;
  const time = Math.max(c1.time, Math.min(c4.time, timeMs));
  const geo = new LocalGeometry(record, place.latitude, place.longitude, place.elevation, circumstances.deltaT);
  geo.update((time + circumstances.deltaT * 1000 - recordEpochMs(record)) / MS_PER_HOUR);

  // Sun radius s and Moon radius k in the fundamental plane (see coverage): penumbra = s + k, umbra = s - k.
  const s = (geo.penumbra + geo.umbra) / 2;
  const k = (geo.penumbra - geo.umbra) / 2;
  const sun = sunPosition(time, place);
  const angles = geo.angles();
  return {
    time,
    sun: { azimuth: sun.azimuth, elevation: sun.elevation, apparentElevation: sun.apparentElevation },
    sunUp: sun.elevation > horizonThreshold(place.elevation),
    sunRadius: sun.semiDiameter,
    moonRadius: (sun.semiDiameter * k) / s,
    separation: geo.distance / s,
    positionAngle: degrees360(angles.moon),
    vertexAngle: degrees360(angles.moonVertex),
    ...coverage(geo.distance, geo.penumbra, geo.umbra),
  };
}
