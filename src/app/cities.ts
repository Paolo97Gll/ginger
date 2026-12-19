import type { City, NearestCity } from '../data/cities/cities';
import type { CityClient } from '../data/cities/client';
import type { Language } from '../i18n';

let client: Promise<CityClient> | undefined;

/** The shared cities worker client; module and worker are loaded on first use so they stay out of the initial bundle. */
export function getCityClient(): Promise<CityClient> {
  client ??= import('../data/cities/client').then((module) => new module.CityClient());
  return client;
}

/** Searches the offline cities dataset. */
export async function searchCities(query: string, limit = 8): Promise<City[]> {
  return (await getCityClient()).search(query, limit);
}

/** Nearest city to a point within `maxKm` (default 50 km). */
export async function nearestCity(lat: number, lon: number, maxKm = 50): Promise<NearestCity | null> {
  return (await getCityClient()).nearest(lat, lon, maxKm);
}

/** Name of a city in the user's language (the dataset has Italian names). */
export function cityName(city: City, language: Language): string {
  return language === 'it' && city.nameIt ? city.nameIt : city.name;
}
