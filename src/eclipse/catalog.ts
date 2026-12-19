import type { EclipseRecord } from '../data/eclipses';
import { getEclipseRecords } from '../data/eclipses';
import { checkPlace } from '../engine/sun';
import { defaultDeltaT, localCircumstances } from './circumstances';
import { horizonThreshold, LocalGeometry, recordEpochMs } from './geometry';
import type { EclipseCircumstances } from './types';

const DEG = Math.PI / 180;
const MS_PER_HOUR = 3_600_000;
/** Step of the pre-screen scan in hours; the penumbra moves at most about 0.75 Earth radii per hour relative to a place. */
const PRESCREEN_STEP = 0.25;
/** Margins of the pre-screen: distance in Earth radii and Sun elevation in degrees, each covering half a step. */
const DISTANCE_MARGIN = 0.15;
const ELEVATION_MARGIN = 2.5;

/** Category of the catalog `type` string (first character: T, A, H, P). */
export type EclipseCategory = 'total' | 'annular' | 'hybrid' | 'partial';

/** Eclipse type filter. Hybrid (annular-total) eclipses match both `total` and `annular`. */
export type EclipseFilter = 'all' | 'total' | 'annular' | 'partial';

const CATEGORIES: Record<string, EclipseCategory> = { T: 'total', A: 'annular', H: 'hybrid', P: 'partial' };

/** Global category of a record; the sub-type letters of the catalog (Tm, A+, H3, ...) do not change it. */
export function eclipseCategory(record: EclipseRecord): EclipseCategory {
  return CATEGORIES[record.type.charAt(0).toUpperCase()] ?? 'partial';
}

/** Whether a category passes a type filter; a hybrid eclipse is both total and annular along its path. */
export function matchesFilter(category: EclipseCategory, filter: EclipseFilter): boolean {
  return (
    filter === 'all' || category === filter || (category === 'hybrid' && (filter === 'total' || filter === 'annular'))
  );
}

/**
 * Cheap conservative test: false only when the place certainly does not see the eclipse, either because the penumbra
 * never reaches it or because the Sun is below the horizon throughout. Scans the window every quarter hour (about 25
 * evaluations of the elements, no root finding, no Sun ephemeris).
 */
export function mayBeVisible(
  record: EclipseRecord,
  placeInput: { latitude: number; longitude: number; elevation?: number },
  deltaT: number = defaultDeltaT(record),
): boolean {
  const place = checkPlace(placeInput);
  const geo = new LocalGeometry(record, place.latitude, place.longitude, place.elevation, deltaT);
  const sinLat = Math.sin(place.latitude * DEG);
  const cosLat = Math.cos(place.latitude * DEG);
  const threshold = horizonThreshold(place.elevation) - ELEVATION_MARGIN;
  const steps = Math.ceil((record.tmax - record.tmin) / PRESCREEN_STEP);
  for (let i = 0; i <= steps; i++) {
    geo.update(record.tmin + (i * (record.tmax - record.tmin)) / steps);
    if (geo.distance - geo.penumbra > DISTANCE_MARGIN) continue;
    // Sun elevation from the shadow-axis declination and hour angle (the axis points at the Sun's centre).
    const sinElevation =
      sinLat * Math.sin(geo.declination) + cosLat * Math.cos(geo.declination) * Math.cos(geo.hourAngle);
    if (Math.asin(Math.max(-1, Math.min(1, sinElevation))) / DEG > threshold) return true;
  }
  return false;
}

/** An eclipse of the catalog with its position in chronological order. */
export interface EclipseEntry {
  index: number;
  record: EclipseRecord;
  category: EclipseCategory;
}

/**
 * The eclipse catalog with a lazy per-place visibility computation. Local circumstances are only computed when asked
 * for (after the pre-screen) and cached for the last place used, so that a list of 463 eclipses can show "visible
 * here" without computing everything up front.
 */
export class EclipseCatalog {
  readonly #entries: readonly EclipseEntry[];
  readonly #deltaT: number | undefined;
  #placeKey = '';
  #cache = new Map<number, EclipseCircumstances | null>();

  /**
   * @param records chronological records; default the bundled catalog
   * @param deltaT fixed Delta T in seconds for all eclipses; default the engine forecast at each eclipse date
   */
  constructor(records: readonly EclipseRecord[] = getEclipseRecords(), deltaT?: number) {
    this.#entries = records.map((record, index) => ({ index, record, category: eclipseCategory(record) }));
    this.#deltaT = deltaT;
  }

  /** Entries in chronological order, optionally restricted by type filter. */
  list(filter: EclipseFilter = 'all'): readonly EclipseEntry[] {
    return filter === 'all' ? this.#entries : this.#entries.filter((e) => matchesFilter(e.category, filter));
  }

  /** Entries (in the optional filter) whose global eclipse is not over yet at `nowMs`: the maximum plus 3 hours. */
  upcoming(nowMs: number, filter: EclipseFilter = 'all'): EclipseEntry[] {
    return this.list(filter).filter((entry) => recordEpochMs(entry.record) + 3 * MS_PER_HOUR >= nowMs);
  }

  /** Full local circumstances of an eclipse for a place, cached for the last place. */
  circumstances(
    index: number,
    place: { latitude: number; longitude: number; elevation?: number },
  ): EclipseCircumstances {
    const checked = checkPlace(place);
    const key = `${checked.latitude}|${checked.longitude}|${checked.elevation}`;
    if (key !== this.#placeKey) {
      this.#placeKey = key;
      this.#cache.clear();
    }
    let result = this.#cache.get(index);
    if (!result) {
      const record = this.#entries[index].record;
      result = localCircumstances(record, checked, { deltaT: this.#deltaT });
      this.#cache.set(index, result);
    }
    return result;
  }

  /** True when the place sees at least a partial eclipse with the Sun above the horizon at some time. */
  isVisible(index: number, place: { latitude: number; longitude: number; elevation?: number }): boolean {
    const checked = checkPlace(place);
    const key = `${checked.latitude}|${checked.longitude}|${checked.elevation}`;
    if (key === this.#placeKey && this.#cache.has(index)) return this.#cache.get(index).visible;
    if (!mayBeVisible(this.#entries[index].record, checked, this.#deltaT)) return false;
    return this.circumstances(index, checked).visible;
  }

  /**
   * First eclipse (in the optional filter) visible from the place whose last contact is not before `nowMs`.
   *
   * @param visibleOnly when false the first eclipse of the filter ending after `nowMs` is returned, visible or not
   */
  next(
    place: { latitude: number; longitude: number; elevation?: number },
    nowMs: number,
    filter: EclipseFilter = 'all',
    visibleOnly = true,
  ): { entry: EclipseEntry; circumstances: EclipseCircumstances | null } | null {
    for (const entry of this.list(filter)) {
      // The whole eclipse is over some 8 hours after the reference time at the latest.
      if (recordEpochMs(entry.record) + 8 * MS_PER_HOUR < nowMs) continue;
      if (!visibleOnly) return { entry, circumstances: null };
      if (!this.isVisible(entry.index, place)) continue;
      const circumstances = this.circumstances(entry.index, place);
      if (circumstances.c4.time >= nowMs) return { entry, circumstances };
    }
    return null;
  }
}

let defaultCatalog: EclipseCatalog | undefined;

/** Next eclipse visible from a place (partial or better, Sun above the horizon at some time) from now on. */
export function nextEclipseFor(
  place: { latitude: number; longitude: number; elevation?: number },
  nowMs: number,
  filter: EclipseFilter = 'all',
): { entry: EclipseEntry; circumstances: EclipseCircumstances } | null {
  defaultCatalog ??= new EclipseCatalog();
  return defaultCatalog.next(place, nowMs, filter) as {
    entry: EclipseEntry;
    circumstances: EclipseCircumstances;
  } | null;
}
