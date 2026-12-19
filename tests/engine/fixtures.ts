import reference from '../fixtures/solar/reference.json';
import seasonsTable from '../fixtures/solar/seasons.json';
import timeZones from '../fixtures/solar/timezones.json';

/** Position sample: time, geometric elevation, apparent elevation, azimuth, declination, right ascension. */
export type PositionSample = [number, number | null, number | null, number | null, number | null, number | null];

/** One place and local date of `reference.json`. */
export interface ReferenceCase {
  place: number;
  date: string;
  start: number;
  end: number;
  crossings: Record<string, [number[], number[]]>;
  transits: { noon: number[]; midnight: number[] };
  positions: PositionSample[];
  astral?: Record<string, number | null | [number, number, number][]>;
}

/** A place of `reference.json`. */
export interface ReferencePlace {
  name: string;
  lat: number;
  lon: number;
  elevation: number;
  zone: string;
}

/** Skyfield and Astral reference events and positions. */
export const referenceData = reference as unknown as { places: ReferencePlace[]; cases: ReferenceCase[] };
/** Skyfield equinoxes and solstices by year. */
export const seasonsData = seasonsTable as unknown as { years: Record<string, number[]> };
/** zoneinfo day boundaries and offsets. */
export const timeZoneData = timeZones as unknown as {
  cases: { zone: string; date: string; start: number; end: number; probes: number[]; offsets: number[] }[];
};

/** Parses "YYYY-MM-DD". */
export function parseDate(text: string): { year: number; month: number; day: number } {
  const [year, month, day] = text.split('-').map(Number);
  return { year, month, day };
}

/** Latitude band label used for the tolerances. */
export function latitudeBand(latitude: number): 'low' | 'mid' | 'subpolar' | 'polar' {
  const a = Math.abs(latitude);
  return a < 60 ? 'low' : a < 66.5 ? 'mid' : a < 80 ? 'subpolar' : 'polar';
}
