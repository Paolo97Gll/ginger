// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { FavoritesStore } from '../../src/app/favorites';
import type { Location } from '../../src/app/types';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string): string | null => map.get(key) ?? null,
    setItem: (key: string, value: string): void => void map.set(key, value),
    removeItem: (key: string): void => void map.delete(key),
  } as unknown as Storage;
}

const milan: Location = {
  name: 'Milan',
  nameIt: 'Milano',
  latitude: 45.4642,
  longitude: 9.19,
  elevation: 122,
  timezone: 'Europe/Rome',
  source: 'city',
};
const rome: Location = { ...milan, name: 'Rome', nameIt: 'Roma', latitude: 41.9, longitude: 12.5 };

describe('FavoritesStore', () => {
  it('reloads when another window changes the list or clears the storage', () => {
    const storage = memoryStorage();
    const store = new FavoritesStore(storage);
    const other = new FavoritesStore(storage);
    other.add(milan);
    window.dispatchEvent(new StorageEvent('storage', { key: 'ginger.favorites' }));
    store.add(rome);
    expect(store.state.map((place) => place.name)).toEqual(['Milan', 'Rome']);

    storage.removeItem('ginger.favorites');
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(store.state).toEqual([]);
  });

  it('keeps the list and says it is not saved when the device storage is full', () => {
    const storage = memoryStorage();
    const write = storage.setItem;
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const store = new FavoritesStore(storage);
    const seen: boolean[] = [];
    store.subscribe(() => seen.push(store.saved));
    store.add(milan);
    storage.setItem = write;
    store.add(rome);
    expect(store.state).toHaveLength(2);
    expect(seen).toEqual([false, true]);
  });

  it('starts empty and adds, persists and removes', () => {
    const storage = memoryStorage();
    const store = new FavoritesStore(storage);
    expect(store.state).toEqual([]);
    store.add(milan);
    store.add(rome);
    expect(store.state.map((place) => place.name)).toEqual(['Milan', 'Rome']);
    expect(new FavoritesStore(storage).state).toEqual([milan, rome]);
    store.remove(0);
    expect(store.state).toEqual([rome]);
    expect(new FavoritesStore(storage).state).toEqual([rome]);
  });

  it('notifies subscribers', () => {
    const store = new FavoritesStore(memoryStorage());
    let calls = 0;
    store.subscribe(() => calls++);
    store.add(milan);
    store.remove(0);
    expect(calls).toBe(2);
  });

  it('never stores a GPS source', () => {
    const store = new FavoritesStore(memoryStorage());
    store.add({ ...milan, source: 'gps' });
    expect(store.state[0].source).toBe('custom');
  });

  it('ignores invalid storage and drops invalid entries', () => {
    expect(new FavoritesStore(memoryStorage({ 'ginger.favorites': 'not json' })).state).toEqual([]);
    expect(new FavoritesStore(memoryStorage({ 'ginger.favorites': '{"a":1}' })).state).toEqual([]);
    const mixed = [
      milan,
      { ...rome, timezone: 'Nowhere/Land' },
      { ...rome, latitude: 'x' },
      { ...rome, source: 'gps' },
      null,
      rome,
    ];
    const store = new FavoritesStore(memoryStorage({ 'ginger.favorites': JSON.stringify(mixed) }));
    expect(store.state.map((place) => place.name)).toEqual(['Milan', 'Rome']);
  });

  it('finds a favorite within about 1 km', () => {
    const store = new FavoritesStore(memoryStorage());
    store.add(milan);
    expect(store.findNear({ ...rome, latitude: 45.4642 + 0.005, longitude: 9.19 })).toBe(store.state[0]);
    expect(store.findNear({ ...rome, latitude: 45.4642 + 0.02, longitude: 9.19 })).toBeUndefined();
    expect(store.findNear(rome)).toBeUndefined();
  });
});
