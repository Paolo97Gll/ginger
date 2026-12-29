// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { SettingsStore } from '../../src/app/settings';
import { defaultSettings } from '../../src/app/types';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  } as Storage;
}

describe('SettingsStore', () => {
  it('starts with the defaults', () => {
    expect(new SettingsStore(memoryStorage()).state).toEqual(defaultSettings);
  });

  it('persists changes and reloads them', () => {
    const storage = memoryStorage();
    const store = new SettingsStore(storage);
    let notified = 0;
    store.subscribe(() => notified++);
    store.update({ north: 'magnetic', language: 'it', hub: 'shadow', mapProjection: 'mercator' });
    expect(notified).toBe(1);
    const reloaded = new SettingsStore(storage);
    expect(reloaded.state).toMatchObject({
      north: 'magnetic',
      language: 'it',
      hub: 'shadow',
      mapProjection: 'mercator',
      elevationCorrection: true,
    });
  });

  it('keeps the change in memory when the device storage is full', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const store = new SettingsStore(storage);
    store.update({ north: 'magnetic' });
    expect(store.state.north).toBe('magnetic');
  });

  it('reloads when another window changes the settings or clears the storage', () => {
    const storage = memoryStorage();
    const store = new SettingsStore(storage);
    new SettingsStore(storage).update({ north: 'magnetic' });
    window.dispatchEvent(new StorageEvent('storage', { key: 'ginger.settings' }));
    store.update({ hub: 'shadow' });
    expect(store.state).toMatchObject({ north: 'magnetic', hub: 'shadow' });

    storage.removeItem('ginger.settings');
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(store.state).toEqual(defaultSettings);
  });

  it('goes back to automatic language', () => {
    const storage = memoryStorage();
    const store = new SettingsStore(storage);
    store.update({ language: 'it' });
    store.update({ language: undefined });
    expect(new SettingsStore(storage).state.language).toBeUndefined();
  });

  it('ignores corrupt or invalid stored values', () => {
    expect(new SettingsStore(memoryStorage({ 'ginger.settings': '{not json' })).state).toEqual(defaultSettings);
    const store = new SettingsStore(
      memoryStorage({
        'ginger.settings': JSON.stringify({
          north: 'up',
          hub: 3,
          language: 'fr',
          mapProjection: 'flat',
          showMagicLight: false,
        }),
      }),
    );
    expect(store.state).toEqual({ ...defaultSettings, showMagicLight: false });
  });
});
