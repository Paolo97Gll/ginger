import { cityById, type CityIndex, createCityIndex, nearestCity, searchCities } from './cities';
import assetUrl from './cities.bin?url';
import type { CityRequest, CityResponse } from './client';

/** Dedicated worker scope, reduced to what is used here (the project does not load the WebWorker lib). */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<CityRequest>) => void) | null;
  postMessage(message: CityResponse): void;
};

let loading: Promise<CityIndex> | null = null;

/** Loads the precached asset once; a failure is not cached so that the next request retries. */
function loadIndex(): Promise<CityIndex> {
  loading ??= fetch(assetUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`Cities asset: HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then(createCityIndex)
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

scope.onmessage = async ({ data }) => {
  try {
    const index = await loadIndex();
    const result =
      data.type === 'search'
        ? searchCities(index, data.query, data.limit)
        : data.type === 'nearest'
          ? nearestCity(index, data.lat, data.lon, data.maxKm)
          : cityById(index, data.cityId);
    scope.postMessage({ id: data.id, result });
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
