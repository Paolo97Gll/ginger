import type { Location } from '../app/types';
import {
  addDays,
  ASTRONOMICAL_ELEVATION,
  BLUE_LOWER_ELEVATION,
  CIVIL_ELEVATION,
  dailyEvents,
  endOfLocalDate,
  GOLDEN_BLUE_ELEVATION,
  GOLDEN_UPPER_ELEVATION,
  HORIZON_ELEVATION,
  horizonDip,
  type LocalDate,
  NAUTICAL_ELEVATION,
  startOfLocalDate,
  sunPosition,
} from '../engine';

/*
 * Pure geometry of the Solar Wheel: no Preact, no DOM. The wheel covers the local calendar date from its first to
 * its last instant. An angle is measured in degrees from the bottom of the dial (local midnight) and grows
 * clockwise on screen: 90 is the left (06:00), 180 the top (noon), 270 the right (18:00). On days of 23 or 25 hours
 * the dial still closes, so an hour is a bit narrower or wider than 15 degrees; the hour ticks sit at the instants
 * of the real local clock hours.
 */

/** Bands of the outer ring, from the brightest to the darkest. */
export type OuterPhase = 'day' | 'civil' | 'nautical' | 'astronomical' | 'night';

/** Kind of an inner arc. */
export type MagicKind = 'golden' | 'blue';

/** Contiguous part of the outer ring. */
export interface WheelSegment {
  phase: OuterPhase;
  /** Start and end angles, degrees in [0, 360]. */
  start: number;
  end: number;
  /** Start and end instants (epoch ms). */
  startTime: number;
  endTime: number;
}

/** Part of an inner arc (golden or blue hour). */
export interface WheelArc {
  kind: MagicKind;
  start: number;
  end: number;
  startTime: number;
  endTime: number;
}

/** Hour tick outside the ring. */
export interface WheelTick {
  angle: number;
  /** Local clock hour, 0-23. */
  hour: number;
  /** 0 regular hour, 1 every 3 hours, 2 every 6 hours. */
  level: 0 | 1 | 2;
  /** Hour label (two digits), present every 3 hours. */
  label?: string;
}

/** Everything needed to draw the static part of the wheel. */
export interface WheelModel {
  /** First instant of the local date and first instant after it (epoch ms). */
  startTime: number;
  endTime: number;
  segments: WheelSegment[];
  arcs: WheelArc[];
  ticks: WheelTick[];
}

/** Model-affecting options. */
export interface ModelOptions {
  showMagicLight: boolean;
  elevationCorrection: boolean;
}

/** Radii and size of the drawing, in viewBox units. */
export const DIAL = {
  size: 300,
  centre: 150,
  ringOuter: 118,
  ringInner: 84,
  arc: 76,
  markerRadius: 101,
  tickStart: 122,
  labelRadius: 141,
} as const;

const HOUR_MS = 3_600_000;

/** Angle of an instant on the dial, clamped to [0, 360]. Zero when the day has no length (skipped date). */
export function angleOf(model: Pick<WheelModel, 'startTime' | 'endTime'>, timeMs: number): number {
  const span = model.endTime - model.startTime;
  if (!(span > 0)) return 0;
  return Math.min(360, Math.max(0, ((timeMs - model.startTime) / span) * 360));
}

/** Angle of a point of the dial (viewBox units): the inverse of {@link polarPoint}, in [0, 360). */
export function angleOfPoint(x: number, y: number): number {
  const angle = (Math.atan2(DIAL.centre - x, y - DIAL.centre) * 180) / Math.PI;
  return (angle + 360) % 360;
}

/**
 * Angle followed by a dragged marker. The day is not a circle: a jump of more than half a turn is the pointer going
 * across midnight, so the marker stays at the end of the day it came from instead of wrapping around.
 */
export function followAngle(raw: number, previous: number): number {
  if (Math.abs(raw - previous) <= 180) return raw;
  return previous > 180 ? 360 : 0;
}

/** Instant of a dial angle, snapped to the minute and kept within the day (up to 23:59:59). */
export function timeOfAngle(model: Pick<WheelModel, 'startTime' | 'endTime'>, angle: number): number {
  const { startTime, endTime } = model;
  const minutes = Math.round(((endTime - startTime) * angle) / 360 / 60_000);
  return Math.min(startTime + minutes * 60_000, endTime - 1000);
}

/** Instant `minutes` after (or before) the minute `timeMs` is in, kept within the day. */
export function stepTime(model: Pick<WheelModel, 'startTime' | 'endTime'>, timeMs: number, minutes: number): number {
  const { startTime, endTime } = model;
  const step = Math.floor((timeMs - startTime) / 60_000) + minutes;
  return Math.min(Math.max(startTime + step * 60_000, startTime), endTime - 1000);
}

/** Point of the dial at an angle and radius, in viewBox units. */
export function polarPoint(angle: number, radius: number): [number, number] {
  const a = (angle * Math.PI) / 180;
  return [DIAL.centre - radius * Math.sin(a), DIAL.centre + radius * Math.cos(a)];
}

function num(value: number): string {
  return value.toFixed(2);
}

/** Path of a ring segment between two angles (a full turn is drawn as two halves). */
export function ringSegmentPath(start: number, end: number, outer = DIAL.ringOuter, inner = DIAL.ringInner): string {
  if (end - start >= 360 - 1e-6) {
    const middle = start + 180;
    return `${ringSegmentPath(start, middle, outer, inner)}${ringSegmentPath(middle, end, outer, inner)}`;
  }
  const large = end - start > 180 ? 1 : 0;
  const [ox0, oy0] = polarPoint(start, outer);
  const [ox1, oy1] = polarPoint(end, outer);
  const [ix0, iy0] = polarPoint(start, inner);
  const [ix1, iy1] = polarPoint(end, inner);
  return (
    `M${num(ox0)} ${num(oy0)}A${outer} ${outer} 0 ${large} 1 ${num(ox1)} ${num(oy1)}` +
    `L${num(ix1)} ${num(iy1)}A${inner} ${inner} 0 ${large} 0 ${num(ix0)} ${num(iy0)}Z`
  );
}

/** Path of an open arc at a radius between two angles (a full turn is drawn as two halves). */
export function arcPath(start: number, end: number, radius = DIAL.arc): string {
  if (end - start >= 360 - 1e-6) {
    const middle = start + 180;
    return `${arcPath(start, middle, radius)}${arcPath(middle, end, radius)}`;
  }
  const large = end - start > 180 ? 1 : 0;
  const [x0, y0] = polarPoint(start, radius);
  const [x1, y1] = polarPoint(end, radius);
  return `M${num(x0)} ${num(y0)}A${radius} ${radius} 0 ${large} 1 ${num(x1)} ${num(y1)}`;
}

/** Width of the gap that marks midnight, in viewBox units: 1.5 times the earlier 2.8 bar, about 5 times the 0.8 separators. */
export const MIDNIGHT_GAP = 4.2;

/**
 * Gap across the ring at the bottom of the dial (angle 0), drawn in the surface colour like the separators between
 * segments but wider. The wheel shows one local date [00:00, 24:00) wrapped into a circle, so the two sides of the
 * gap are not contiguous in time (evening of the date on one side, early morning of the same date on the other):
 * segments are never merged across it, whatever their phases, and the gap says so.
 */
export function midnightGapPath(): string {
  const half = MIDNIGHT_GAP / 2;
  const [x, y0] = polarPoint(0, DIAL.ringInner);
  const [, y1] = polarPoint(0, DIAL.ringOuter);
  return `M${num(x - half)} ${num(y0)}H${num(x + half)}V${num(y1)}H${num(x - half)}Z`;
}

/** Path of a radial tick between two radii at an angle. */
export function radialPath(angle: number, from: number, to: number): string {
  const [x0, y0] = polarPoint(angle, from);
  const [x1, y1] = polarPoint(angle, to);
  return `M${num(x0)} ${num(y0)}L${num(x1)} ${num(y1)}`;
}

/** Outer ring band for a geometric elevation of the Sun's centre; `horizon` is the sunrise/sunset elevation. */
export function outerPhaseFor(elevation: number, horizon: number): OuterPhase {
  if (elevation >= horizon) return 'day';
  if (elevation >= CIVIL_ELEVATION) return 'civil';
  if (elevation >= NAUTICAL_ELEVATION) return 'nautical';
  if (elevation >= ASTRONOMICAL_ELEVATION) return 'astronomical';
  return 'night';
}

/** Inner arc kind for a geometric elevation, or null outside golden and blue hour. */
export function magicKindFor(elevation: number): MagicKind | null {
  if (elevation >= GOLDEN_UPPER_ELEVATION) return null;
  if (elevation >= GOLDEN_BLUE_ELEVATION) return 'golden';
  if (elevation >= BLUE_LOWER_ELEVATION) return 'blue';
  return null;
}

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

/** Local clock hour and minute of an instant. */
function clockOf(timeMs: number, timeZone: string): { hour: number; minute: number } {
  let formatter = clockFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' });
    clockFormatters.set(timeZone, formatter);
  }
  let hour = 0;
  let minute = 0;
  for (const part of formatter.formatToParts(timeMs)) {
    if (part.type === 'hour') hour = Number(part.value) % 24;
    else if (part.type === 'minute') minute = Number(part.value);
  }
  return { hour, minute };
}

/** Hour ticks of the day: every instant that is a whole local clock hour. */
function buildTicks(startTime: number, endTime: number, timeZone: string): WheelTick[] {
  const ticks: WheelTick[] = [];
  const span = endTime - startTime;
  for (let t = startTime; t < endTime; t += HOUR_MS / 2) {
    const { hour, minute } = clockOf(t, timeZone);
    if (minute !== 0) continue;
    const level = hour % 6 === 0 ? 2 : hour % 3 === 0 ? 1 : 0;
    ticks.push({
      angle: ((t - startTime) / span) * 360,
      hour,
      level,
      label: level > 0 ? String(hour).padStart(2, '0') : undefined,
    });
  }
  return ticks;
}

/**
 * Builds the wheel of a local date. The boundaries are the crossings of the engine's daily events of the previous,
 * the same and the next solar day that fall in the local day (so they are exactly the event times the engine
 * reports); each interval between consecutive boundaries is classified by the Sun elevation at its midpoint.
 * Polar day or night gives one full segment, a white night never reaches the night colour.
 */
export function buildWheelModel(location: Location, date: LocalDate, options: ModelOptions): WheelModel {
  const { timezone } = location;
  const startTime = startOfLocalDate(date, timezone);
  const endTime = endOfLocalDate(date, timezone);
  const horizon = HORIZON_ELEVATION - (options.elevationCorrection ? horizonDip(location.elevation ?? 0) : 0);
  const phaseAt = (timeMs: number) => outerPhaseFor(sunPosition(timeMs, location).elevation, horizon);
  if (!(endTime > startTime)) {
    // Skipped calendar date (for example Samoa, 2011-12-30): nothing to draw but a ring in the phase of that instant.
    const phase = phaseAt(startTime);
    return { startTime, endTime, segments: [{ phase, start: 0, end: 360, startTime, endTime }], arcs: [], ticks: [] };
  }

  const boundaries = new Set<number>();
  for (const offset of [-1, 0, 1]) {
    const daily = dailyEvents(location, addDays(date, offset), timezone, {
      elevationCorrection: options.elevationCorrection,
    });
    for (const result of Object.values(daily.events)) {
      if (result.kind === 'time' && result.time > startTime && result.time < endTime) boundaries.add(result.time);
    }
  }
  const times = [startTime, ...[...boundaries].sort((a, b) => a - b), endTime];
  const span = endTime - startTime;
  const angle = (t: number) => (t === endTime ? 360 : ((t - startTime) / span) * 360);

  const segments: WheelSegment[] = [];
  const arcs: WheelArc[] = [];
  for (let i = 0; i + 1 < times.length; i++) {
    const [from, to] = [times[i], times[i + 1]];
    if (!(to > from)) continue;
    const elevation = sunPosition((from + to) / 2, location).elevation;
    const phase = outerPhaseFor(elevation, horizon);
    const last = segments[segments.length - 1];
    if (last && last.phase === phase) {
      last.end = angle(to);
      last.endTime = to;
    } else segments.push({ phase, start: angle(from), end: angle(to), startTime: from, endTime: to });
    const kind = options.showMagicLight ? magicKindFor(elevation) : null;
    if (!kind) continue;
    const lastArc = arcs[arcs.length - 1];
    if (lastArc && lastArc.kind === kind && lastArc.endTime === from) {
      lastArc.end = angle(to);
      lastArc.endTime = to;
    } else arcs.push({ kind, start: angle(from), end: angle(to), startTime: from, endTime: to });
  }
  return { startTime, endTime, segments, arcs, ticks: buildTicks(startTime, endTime, timezone) };
}

const MAX_CACHED_MODELS = 32;
const models = new Map<string, WheelModel>();

/** Memoized {@link buildWheelModel}: the same place, date and options return the same object. */
export function wheelModel(location: Location, date: LocalDate, options: ModelOptions): WheelModel {
  const key = [
    location.latitude,
    location.longitude,
    location.elevation ?? 0,
    location.timezone,
    `${date.year}-${date.month}-${date.day}`,
    options.elevationCorrection,
    options.showMagicLight,
  ].join('|');
  let model = models.get(key);
  if (!model) {
    model = buildWheelModel(location, date, options);
    if (models.size >= MAX_CACHED_MODELS) models.delete(models.keys().next().value);
    models.set(key, model);
  }
  return model;
}
