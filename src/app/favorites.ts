import { distanceMetres, parseLocation } from './location';
import { deviceStorage, trySave } from './storage';
import { Store, useStore } from './store';
import type { Location } from './types';

const STORAGE_KEY = 'ginger.favorites';
/** A new favorite closer than this to an existing one is reported as a likely duplicate. */
export const NEAR_DUPLICATE_M = 1000;

/**
 * Favorite places, persisted on the device only. A favorite is a plain `Location` (never a GPS one), identified by
 * its position in the list; new ones go last. Invalid stored entries are dropped on load.
 */
export class FavoritesStore extends Store<Location[]> {
  readonly #storage: Storage;
  /** False when the last change could not be written to the device. */
  saved = true;

  constructor(storage: Storage = deviceStorage()) {
    super(FavoritesStore.#load(storage));
    this.#storage = storage;
    // Another window changed the list (or cleared the storage): reload it, so that the next save keeps its changes.
    globalThis.addEventListener?.('storage', (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      this.saved = true;
      this.set(FavoritesStore.#load(storage));
    });
  }

  /** Appends a place (its GPS source, if any, becomes `custom`, so it never follows the device). */
  add(place: Location): void {
    this.#save([...this.state, place.source === 'gps' ? { ...place, source: 'custom' } : place]);
  }

  /** Removes the favorite at `index`. */
  remove(index: number): void {
    this.#save(this.state.filter((_, i) => i !== index));
  }

  /** The first favorite within {@link NEAR_DUPLICATE_M} of the place, if any. */
  findNear(place: Location): Location | undefined {
    return this.state.find(
      (fav) => distanceMetres(fav.latitude, fav.longitude, place.latitude, place.longitude) <= NEAR_DUPLICATE_M,
    );
  }

  #save(favorites: Location[]): void {
    this.saved = trySave(this.#storage, STORAGE_KEY, JSON.stringify(favorites));
    this.set(favorites);
  }

  static #load(storage: Storage): Location[] {
    try {
      const stored = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]');
      return Array.isArray(stored)
        ? stored.map(parseLocation).filter((place): place is Location => !!place && place.source !== 'gps')
        : [];
    } catch {
      return [];
    }
  }
}

/** The app-wide favorites store. */
export const favoritesStore = new FavoritesStore();

/** Current favorites, re-rendering on change. */
export function useFavorites(): Location[] {
  return useStore(favoritesStore);
}
