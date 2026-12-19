/** Width and height of the wide sky view, in SVG units. */
export const VIEW_WIDTH = 360;
export const VIEW_HEIGHT = 240;

/** Lowest elevation kept in view, so that the horizon and a little ground are always visible. */
const MIN_BOTTOM = -8;
/** Margin in degrees kept above the highest and below the lowest Sun position. */
const MARGIN_TOP = 12;
const MARGIN_BOTTOM = 6;
/** The view never shows less than this elevation above the horizon, so that the horizon stays in the picture. */
const MIN_TOP = 40;
const LOWEST_BOTTOM = -35;

/** Vertical window of the wide sky view, in degrees of elevation, and the resulting scale. */
export interface SkyFrame {
  bottom: number;
  top: number;
  /** SVG units per degree, the same horizontally and vertically (so the azimuth span follows from the width). */
  scale: number;
}

/**
 * Vertical window of the wide view for the Sun elevations to be shown (at the contacts and at the selected instant).
 * The horizon is always inside: the window goes from 8 degrees below it (or the lowest Sun position, plus a margin)
 * up to at least 40 degrees, and up to 12 degrees above the highest Sun position, but never beyond the zenith. A high
 * Sun therefore widens the window (and the azimuth span with it) instead of dropping the horizon out of view.
 */
export function skyFrame(elevations: readonly number[]): SkyFrame {
  const top = Math.min(90, Math.max(MIN_TOP, Math.max(...elevations) + MARGIN_TOP));
  const bottom = Math.max(LOWEST_BOTTOM, Math.min(MIN_BOTTOM, Math.min(...elevations) - MARGIN_BOTTOM));
  return { bottom, top, scale: VIEW_HEIGHT / (top - bottom) };
}

/** Azimuth difference reduced to [-180, 180). */
export function azimuthDelta(azimuth: number, centre: number): number {
  return ((((azimuth - centre) % 360) + 540) % 360) - 180;
}

/** SVG position of a direction, with `centre` (an azimuth) in the middle of the view. */
export function project(frame: SkyFrame, centre: number, azimuth: number, elevation: number): { x: number; y: number } {
  return {
    x: VIEW_WIDTH / 2 + azimuthDelta(azimuth, centre) * frame.scale,
    y: VIEW_HEIGHT - (elevation - frame.bottom) * frame.scale,
  };
}

/** Elevations (every 10 degrees, every 20 for a tall window) of the scale lines above the horizon. */
export function elevationLines(frame: SkyFrame): number[] {
  const step = frame.top - frame.bottom > 80 ? 20 : 10;
  const lines: number[] = [];
  for (let e = step; e <= frame.top; e += step) lines.push(e);
  return lines;
}

/** Compass bearing mark in view: `bearing` is the direction relative to the chosen north (0 to 345 in 15 steps). */
export interface CompassMark {
  bearing: number;
  x: number;
  major: boolean;
}

/**
 * Compass marks every 15 degrees (major every 45) that fall in the view. `declination` is the magnetic declination
 * when the chosen north is magnetic, 0 for true north: a magnetic bearing b lies at true azimuth b + declination.
 */
export function compassMarks(frame: SkyFrame, centre: number, declination: number): CompassMark[] {
  const marks: CompassMark[] = [];
  for (let bearing = 0; bearing < 360; bearing += 15) {
    const x = project(frame, centre, bearing + declination, 0).x;
    if (x >= 0 && x <= VIEW_WIDTH) marks.push({ bearing, x, major: bearing % 45 === 0 });
  }
  return marks;
}

/** Magnification of the Sun's disc in the wide view: drawn radius over true radius (`sunRadius` in degrees). */
export function magnification(frame: SkyFrame, drawnRadius: number, sunRadius: number): number {
  return drawnRadius / (frame.scale * sunRadius);
}

/** Offset in SVG units of the Moon's centre from the Sun's, in the horizon frame (right, down) for a Sun radius `r`. */
export function moonOffset(separation: number, vertexAngle: number, r: number): { x: number; y: number } {
  const v = (vertexAngle * Math.PI) / 180;
  return { x: -Math.sin(v) * separation * r, y: -Math.cos(v) * separation * r };
}
