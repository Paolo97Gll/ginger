import type { City, NearestCity } from './cities';

/** Request sent to the cities worker. */
export type CityRequest =
  | { id: number; type: 'search'; query: string; limit: number }
  | { id: number; type: 'nearest'; lat: number; lon: number; maxKm?: number }
  | { id: number; type: 'byId'; cityId: number };

/** Response sent back by the cities worker. */
export type CityResponse = { id: number; result: unknown } | { id: number; error: string };

/** Distributes over the union so that `id` can be left out. */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

/**
 * Promise based client of the cities Web Worker: the dataset is loaded and searched off the UI thread. The worker is
 * started on first use; the dataset is a precached asset, so everything works offline.
 */
export class CityClient {
  #worker: Worker | null = null;
  #nextId = 1;
  #pending = new Map<number, { resolve: (value: never) => void; reject: (reason: Error) => void }>();

  /** Searches cities by name (see `searchCities`). */
  search(query: string, limit = 10): Promise<City[]> {
    return this.#request({ type: 'search', query, limit });
  }

  /** Finds the nearest city to a point, null when none is within `maxKm` (see `nearestCity`). */
  nearest(lat: number, lon: number, maxKm?: number): Promise<NearestCity | null> {
    return this.#request({ type: 'nearest', lat, lon, maxKm });
  }

  /** Returns a city by GeoNames identifier. */
  byId(cityId: number): Promise<City | null> {
    return this.#request({ type: 'byId', cityId });
  }

  /** Stops the worker; pending requests are rejected. */
  dispose(): void {
    this.#worker?.terminate();
    this.#worker = null;
    this.#fail(new Error('The cities worker was disposed'));
  }

  #request<T>(request: WithoutId<CityRequest>): Promise<T> {
    const worker = this.#start();
    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      worker.postMessage({ ...request, id });
    });
  }

  #start(): Worker {
    if (this.#worker) return this.#worker;
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<CityResponse>) => {
      const response = event.data;
      const pending = this.#pending.get(response.id);
      if (!pending) return;
      this.#pending.delete(response.id);
      if ('error' in response) pending.reject(new Error(response.error));
      else pending.resolve(response.result as never);
    };
    worker.onerror = () => {
      this.#worker = null;
      this.#fail(new Error('The cities worker failed'));
    };
    this.#worker = worker;
    return worker;
  }

  #fail(error: Error): void {
    for (const { reject } of this.#pending.values()) reject(error);
    this.#pending.clear();
  }
}
