import type { City } from '../data/cities/cities';
import { isValidTimeZone } from '../engine';
import { nearestCity } from './cities';
import type { Location } from './types';

const NEAREST_CITY_KM = 50;

/** A point typed by the user, in decimal degrees. */
export interface Coordinates {
  latitude: number;
  longitude: number;
}

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/**
 * Parses "latitude, longitude": two decimal numbers (dot as decimal separator) separated by a comma, a semicolon or
 * whitespace. Returns `'format'` when the text is not two numbers and `'range'` when one is out of bounds.
 */
export function parseCoordinates(text: string): Coordinates | 'format' | 'range' {
  const parts = text.trim().split(/\s*[,;]\s*|\s+/);
  if (parts.length !== 2 || !parts.every((part) => DECIMAL.test(part))) return 'format';
  const [latitude, longitude] = parts.map(Number);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return 'range';
  return { latitude, longitude };
}

/** Loaders of the data that must stay out of the initial bundle; injectable for tests. */
export interface PlaceAtDeps {
  timezoneAt: (lat: number, lon: number) => Promise<string>;
  nearestCity: (lat: number, lon: number, maxKm: number) => Promise<{ city: City } | null>;
}

const defaultDeps: PlaceAtDeps = {
  timezoneAt: async (lat, lon) => (await import('../data/timezone')).timezoneAt(lat, lon),
  nearestCity,
};

/**
 * Builds the place for typed coordinates: time zone offline, elevation of the nearest dataset city within 50 km (else
 * unknown). A given name makes a named place; without one the place is `custom` and holds the nearest city's name
 * ("" when none), which the UI shows as "Near <city>" or the coordinates. Rejects when the time zone is unusable.
 */
export async function placeAt(
  { latitude, longitude }: Coordinates,
  name: string,
  deps: PlaceAtDeps = defaultDeps,
): Promise<Location> {
  const [timezone, nearest] = await Promise.all([
    deps.timezoneAt(latitude, longitude),
    deps.nearestCity(latitude, longitude, NEAREST_CITY_KM).catch((): null => null),
  ]);
  if (!isValidTimeZone(timezone)) throw new Error(`Unknown time zone ${timezone}`);
  const given = name.trim();
  return {
    name: given || nearest?.city.name || '',
    nameIt: given ? undefined : (nearest?.city.nameIt ?? undefined),
    latitude,
    longitude,
    elevation: nearest?.city.elevation ?? undefined,
    timezone,
    source: given ? 'city' : 'custom',
  };
}
