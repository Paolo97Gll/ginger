import { type DailyEvents, dailyEvents } from './daily';
import type { EventOptions, LocalDate, Place } from './types';

/** Coordinates are rounded to this many degrees (about 11 m) before computing and keying. */
const COORDINATE_STEP = 1e-4;

/**
 * Small LRU cache of {@link dailyEvents}. Inputs are rounded (coordinates to 1e-4 degrees, elevation to 1 m) before
 * the computation, so the result is a pure function of the key and never depends on the call order.
 */
export class DailyEventsCache {
  readonly #entries = new Map<string, DailyEvents>();
  readonly #capacity: number;
  #hits = 0;
  #misses = 0;

  /** @param capacity maximum number of days kept */
  constructor(capacity = 64) {
    this.#capacity = Math.max(1, capacity);
  }

  /** Events of a local date, computed on the first request. */
  get(place: Place, date: LocalDate, timeZone: string, options: EventOptions = {}): DailyEvents {
    const rounded: Place = {
      latitude: Math.round(place.latitude / COORDINATE_STEP) * COORDINATE_STEP,
      longitude: Math.round(place.longitude / COORDINATE_STEP) * COORDINATE_STEP,
      elevation: Math.round(place.elevation ?? 0),
    };
    const correction = options.elevationCorrection !== false;
    const key = [
      Math.round(place.latitude / COORDINATE_STEP),
      Math.round(place.longitude / COORDINATE_STEP),
      rounded.elevation,
      `${date.year}-${date.month}-${date.day}`,
      timeZone,
      correction,
    ].join('|');
    const cached = this.#entries.get(key);
    if (cached) {
      this.#hits++;
      // Re-insert to mark as most recently used.
      this.#entries.delete(key);
      this.#entries.set(key, cached);
      return cached;
    }
    this.#misses++;
    const events = dailyEvents(rounded, date, timeZone, { elevationCorrection: correction });
    this.#entries.set(key, events);
    if (this.#entries.size > this.#capacity) this.#entries.delete(this.#entries.keys().next().value);
    return events;
  }

  /** Number of days currently cached. */
  get size(): number {
    return this.#entries.size;
  }

  /** Cache hits and misses since creation or the last {@link clear}. */
  get stats(): { hits: number; misses: number } {
    return { hits: this.#hits, misses: this.#misses };
  }

  /** Empties the cache and resets the statistics. */
  clear(): void {
    this.#entries.clear();
    this.#hits = 0;
    this.#misses = 0;
  }
}
