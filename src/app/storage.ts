/** Minimal in-memory `Storage`, used when localStorage is blocked (some private modes) so the app keeps working. */
class MemoryStorage {
  readonly #map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.#map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#map.set(key, value);
  }

  removeItem(key: string): void {
    this.#map.delete(key);
  }
}

/** The device storage, or an in-memory fallback when it is not available. */
export function deviceStorage(): Storage {
  try {
    const storage = localStorage;
    storage.getItem('ginger.probe');
    return storage;
  } catch {
    return new MemoryStorage() as unknown as Storage;
  }
}
