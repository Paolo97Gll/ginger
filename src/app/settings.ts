import { deviceStorage, trySave } from './storage';
import { Store, useStore } from './store';
import { defaultSettings, type Settings } from './types';

const STORAGE_KEY = 'ginger.settings';

/** User settings persisted in localStorage (device only). Unknown or invalid stored values fall back to defaults. */
export class SettingsStore extends Store<Settings> {
  readonly #storage: Storage;

  constructor(storage: Storage = deviceStorage()) {
    super(SettingsStore.#load(storage));
    this.#storage = storage;
    // Another window changed the settings (or cleared the storage): reload them, so that the next save keeps them.
    globalThis.addEventListener?.('storage', (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) this.set(SettingsStore.#load(storage));
    });
  }

  /** Merges a partial change, persists and notifies. */
  update(change: Partial<Settings>): void {
    const next = { ...this.state, ...change };
    if (next.language === undefined) delete next.language;
    trySave(this.#storage, STORAGE_KEY, JSON.stringify(next));
    this.set(next);
  }

  static #load(storage: Storage): Settings {
    try {
      const stored = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}');
      const settings: Settings = { ...defaultSettings };
      if (typeof stored.showMagicLight === 'boolean') settings.showMagicLight = stored.showMagicLight;
      if (typeof stored.elevationCorrection === 'boolean') settings.elevationCorrection = stored.elevationCorrection;
      if (typeof stored.eclipseSound === 'boolean') settings.eclipseSound = stored.eclipseSound;
      if (stored.north === 'true' || stored.north === 'magnetic') settings.north = stored.north;
      if (['position', 'shadow', 'transition', 'none'].includes(stored.hub)) settings.hub = stored.hub;
      if (stored.mapProjection === 'globe' || stored.mapProjection === 'mercator') {
        settings.mapProjection = stored.mapProjection;
      }
      if (stored.language === 'en' || stored.language === 'it') settings.language = stored.language;
      return settings;
    } catch {
      return { ...defaultSettings };
    }
  }
}

/** The app-wide settings store. */
export const settingsStore = new SettingsStore();

/** Current settings, re-rendering on change. */
export function useSettings(): Settings {
  return useStore(settingsStore);
}
