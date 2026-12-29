import { isValidTimeZone } from '../engine';
import type { Language } from '../i18n';
import type { Location } from './types';

const ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';

/** An online search result: the place and the "region, country" line shown under its name. */
export interface OnlineResult {
  place: Location;
  detail: string;
}

/**
 * Searches Open-Meteo Geocoding (the typed text leaves the device: call it only from an explicit user action).
 * Results with unusable coordinates or an unknown time zone are dropped. Rejects on network or HTTP errors.
 */
export async function searchOnline(
  query: string,
  language: Language,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): Promise<OnlineResult[]> {
  const url = `${ENDPOINT}?name=${encodeURIComponent(query)}&count=8&language=${language}&format=json`;
  const response = await fetcher(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Geocoding failed: ${response.status}`);
  const body: unknown = await response.json();
  const items: unknown = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(items)) return [];
  const results: OnlineResult[] = [];
  for (const item of items as Record<string, unknown>[]) {
    const { name, latitude, longitude, elevation, timezone, admin1, country } = item ?? {};
    if (
      typeof name !== 'string' ||
      !name ||
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180 ||
      typeof timezone !== 'string' ||
      !isValidTimeZone(timezone)
    )
      continue;
    results.push({
      place: {
        name,
        latitude,
        longitude,
        elevation: typeof elevation === 'number' && Number.isFinite(elevation) ? elevation : undefined,
        timezone,
        source: 'city',
      },
      detail: [admin1, country].filter((part) => typeof part === 'string' && part).join(', '),
    });
  }
  return results;
}
