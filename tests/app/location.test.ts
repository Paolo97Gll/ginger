// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { distanceMetres, LocationStore, MOVE_THRESHOLD_M } from '../../src/app/location';
import type { City } from '../../src/data/cities/cities';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  } as Storage;
}

const milan = {
  id: 1,
  name: 'Milan',
  nameIt: 'Milano',
  lat: 45.46,
  lon: 9.19,
  elevation: 122,
  timezone: 'Europe/Rome',
} as City;

type Success = (position: GeolocationPosition) => void;
type Failure = (error: GeolocationPositionError) => void;

/** Fake geolocation that exposes the callbacks of the watch. */
function fakeGeolocation() {
  const handlers: { ok?: Success; fail?: Failure } = {};
  const geolocation = {
    watchPosition: vi.fn((ok: Success, fail: Failure) => {
      handlers.ok = ok;
      handlers.fail = fail;
      return 7;
    }),
    clearWatch: vi.fn(),
  };
  const fix = (latitude: number, longitude: number, altitude: number | null = null, accuracy = 15) =>
    handlers.ok({ coords: { latitude, longitude, altitude, accuracy } } as GeolocationPosition);
  return { geolocation: geolocation as unknown as Geolocation, spy: geolocation, handlers, fix };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeStore(storage = memoryStorage()) {
  const geo = fakeGeolocation();
  const store = new LocationStore({
    storage,
    geolocation: () => geo.geolocation,
    timezoneAt: async () => 'Europe/Rome',
    nearestCity: async () => ({ city: milan }),
  });
  return { store, storage, ...geo };
}

describe('LocationStore', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('selects any place and stops following the GPS', () => {
    const { store, spy, storage } = makeStore();
    store.startGps();
    store.selectPlace({ name: '', latitude: 10, longitude: 20, timezone: 'Africa/Cairo', source: 'custom' });
    expect(spy.clearWatch).toHaveBeenCalled();
    expect(store.state).toMatchObject({ gps: 'off', location: { source: 'custom', timezone: 'Africa/Cairo' } });
    expect(JSON.parse(storage.getItem('ginger.location')).source).toBe('custom');
    store.selectPlace({ name: 'Bad', latitude: 1, longitude: 2, timezone: 'Nowhere/Land', source: 'city' });
    expect(store.state.location.source).toBe('custom');
  });

  it('shows the GPS place even when the device storage is full', async () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const { store, fix } = makeStore(storage);
    store.startGps();
    fix(45.46, 9.19);
    await flush();
    expect(store.state).toMatchObject({ gps: 'active', location: { name: 'Milan', source: 'gps' } });
  });

  it('does not touch the geolocation until started by a gesture', () => {
    const { spy } = makeStore();
    expect(spy.watchPosition).not.toHaveBeenCalled();
  });

  it('starts the watch on demand and builds the place from the first fix', async () => {
    const { store, spy, fix, storage } = makeStore();
    store.startGps();
    expect(spy.watchPosition).toHaveBeenCalledTimes(1);
    expect(store.state.gps).toBe('locating');
    fix(45.47, 9.2);
    await flush();
    expect(store.state.gps).toBe('active');
    expect(store.state.location).toMatchObject({
      name: 'Milan',
      source: 'gps',
      timezone: 'Europe/Rome',
      elevation: 122,
    });
    expect(storage.getItem('ginger.gpsGranted')).toBe('1');
    expect(JSON.parse(storage.getItem('ginger.location'))).toMatchObject({ latitude: 45.47 });
  });

  it('keeps the accuracy of the latest fix without republishing a place that did not move', async () => {
    const { store, fix } = makeStore();
    store.startGps();
    fix(45.47, 9.2, null, 15);
    await flush();
    expect(store.state.accuracy).toBe(15);
    const place = store.state.location;
    fix(45.4701, 9.2, null, 40);
    await flush();
    expect(store.state.accuracy).toBe(40);
    expect(store.state.location).toBe(place);
    fix(45.4701, 9.2, null, Number.NaN);
    await flush();
    expect(store.state.accuracy).toBeUndefined();
  });

  it('shows no accuracy for a city place or from a previous session', async () => {
    const { store, fix } = makeStore();
    store.startGps();
    fix(45.47, 9.2);
    await flush();
    store.selectCity(milan);
    expect(store.state.accuracy).toBeUndefined();
    expect(JSON.stringify(store.state.location)).not.toContain('accuracy');
    const fresh = makeStore(makeStore().storage).store;
    expect(fresh.state.accuracy).toBeUndefined();
  });

  it('prefers the GPS altitude over the nearest city elevation', async () => {
    const { store, fix } = makeStore();
    store.startGps();
    fix(45.47, 9.2, 410);
    await flush();
    expect(store.state.location.elevation).toBe(410);
  });

  it('leaves the elevation undefined when no city is near and the GPS has no altitude', async () => {
    const geo = fakeGeolocation();
    const store = new LocationStore({
      storage: memoryStorage(),
      geolocation: () => geo.geolocation,
      timezoneAt: async () => 'Etc/GMT+8',
      nearestCity: async () => null,
    });
    store.startGps();
    geo.fix(-30, -120);
    await flush();
    expect(store.state.location).toMatchObject({ name: '', elevation: undefined, timezone: 'Etc/GMT+8' });
  });

  it('ignores movements below the threshold and follows larger ones', async () => {
    const { store, fix } = makeStore();
    store.startGps();
    fix(45.0, 9.0);
    await flush();
    const first = store.state.location;
    // About 550 m north.
    fix(45.005, 9.0);
    await flush();
    expect(store.state.location).toBe(first);
    // About 1.7 km north.
    fix(45.015, 9.0);
    await flush();
    expect(store.state.location).not.toBe(first);
    expect(store.state.location.latitude).toBe(45.015);
    expect(distanceMetres(45, 9, 45.005, 9)).toBeLessThan(MOVE_THRESHOLD_M);
    expect(distanceMetres(45, 9, 45.015, 9)).toBeGreaterThan(MOVE_THRESHOLD_M);
  });

  it('drops a pending lookup when a later fix is back at the shown place', async () => {
    const { store, fix } = makeStore();
    store.startGps();
    fix(45.0, 9.0);
    await flush();
    const first = store.state.location;
    fix(45.015, 9.0);
    fix(45.0, 9.0);
    await flush();
    expect(store.state.location).toBe(first);
  });

  it('reports denied and unavailable positions', () => {
    const { store, handlers, storage } = makeStore();
    store.startGps();
    handlers.fail({ code: 2 } as GeolocationPositionError);
    expect(store.state.gps).toBe('unavailable');
    handlers.fail({ code: 3 } as GeolocationPositionError);
    expect(store.state.gps).toBe('unavailable');
    handlers.fail({ code: 1 } as GeolocationPositionError);
    expect(store.state.gps).toBe('denied');
    expect(storage.getItem('ginger.gpsGranted')).toBeNull();
  });

  it('reports a generic error when the place cannot be resolved', async () => {
    const geo = fakeGeolocation();
    const store = new LocationStore({
      storage: memoryStorage(),
      geolocation: () => geo.geolocation,
      timezoneAt: async () => {
        throw new Error('boom');
      },
      nearestCity: async () => null,
    });
    store.startGps();
    geo.fix(45, 9);
    await flush();
    expect(store.state.gps).toBe('error');
  });

  it('reports unavailable when the device has no geolocation', () => {
    const store = new LocationStore({ storage: memoryStorage(), geolocation: () => undefined });
    store.startGps();
    expect(store.state.gps).toBe('unavailable');
  });

  it('selects a city, stops the GPS and persists the place', () => {
    const { store, spy, storage } = makeStore();
    store.startGps();
    store.selectCity(milan);
    expect(spy.clearWatch).toHaveBeenCalledWith(7);
    expect(store.state).toMatchObject({ gps: 'off', location: { name: 'Milan', source: 'city', elevation: 122 } });
    const reloaded = new LocationStore({ storage });
    expect(reloaded.state.location).toMatchObject({ name: 'Milan', timezone: 'Europe/Rome' });
  });

  describe('time zones unknown to the browser', () => {
    const bad = 'Mars/Olympus_Mons';

    it('ignores a city with such a zone', () => {
      const { store } = makeStore();
      store.selectCity(milan);
      store.selectCity({ ...milan, name: 'Nowhere', timezone: bad });
      expect(store.state.location).toMatchObject({ name: 'Milan', timezone: 'Europe/Rome' });
    });

    it('reports a GPS error instead of publishing the place', async () => {
      const geo = fakeGeolocation();
      const store = new LocationStore({
        storage: memoryStorage(),
        geolocation: () => geo.geolocation,
        timezoneAt: async () => bad,
        nearestCity: async () => ({ city: milan }),
      });
      store.startGps();
      geo.fix(45.47, 9.2);
      await flush();
      expect(store.state).toMatchObject({ gps: 'error', location: null });
    });

    it('drops a stored place with such a zone at launch', () => {
      const stored = { name: 'Nowhere', latitude: 1, longitude: 2, timezone: bad, source: 'city' };
      const store = new LocationStore({ storage: memoryStorage({ 'ginger.location': JSON.stringify(stored) }) });
      expect(store.state.location).toBeNull();
    });
  });

  describe('resume at launch', () => {
    const gpsPlace = JSON.stringify({ name: '', latitude: 1, longitude: 2, timezone: 'Europe/Rome', source: 'gps' });

    it('is locating from the start for a granted GPS place, and off again when it must ask', async () => {
      vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'prompt' }) } });
      const { store } = makeStore(memoryStorage({ 'ginger.gpsGranted': '1', 'ginger.location': gpsPlace }));
      expect(store.state.gps).toBe('locating');
      await store.resumeGps();
      expect(store.state.gps).toBe('off');
    });

    it('does nothing without a previous grant', async () => {
      const { store, spy } = makeStore();
      await store.resumeGps();
      expect(spy.watchPosition).not.toHaveBeenCalled();
      expect(store.state.gps).toBe('off');
    });

    it('restarts the watch when the permission is still granted', async () => {
      vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'granted' }) } });
      const { store, spy } = makeStore(memoryStorage({ 'ginger.gpsGranted': '1' }));
      await store.resumeGps();
      expect(spy.watchPosition).toHaveBeenCalledTimes(1);
    });

    it('falls back to the gesture state when the permission must be asked again', async () => {
      vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'prompt' }) } });
      const { store, spy } = makeStore(memoryStorage({ 'ginger.gpsGranted': '1' }));
      await store.resumeGps();
      expect(spy.watchPosition).not.toHaveBeenCalled();
      expect(store.state.gps).toBe('off');
    });

    it('shows the denied state when the permission was revoked', async () => {
      vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'denied' }) } });
      const { store } = makeStore(memoryStorage({ 'ginger.gpsGranted': '1' }));
      await store.resumeGps();
      expect(store.state.gps).toBe('denied');
    });

    it('tries anyway when the Permissions API is missing', async () => {
      vi.stubGlobal('navigator', {});
      const { store, spy } = makeStore(memoryStorage({ 'ginger.gpsGranted': '1' }));
      await store.resumeGps();
      expect(spy.watchPosition).toHaveBeenCalledTimes(1);
    });

    for (const outcome of ['resolves', 'throws']) {
      it(`leaves a place chosen while the permission query is pending (${outcome})`, async () => {
        let settle: () => void;
        const query = () =>
          new Promise((resolve, reject) => {
            settle = () => (outcome === 'throws' ? reject(new Error('no')) : resolve({ state: 'granted' }));
          });
        vi.stubGlobal('navigator', { permissions: { query } });
        const { store, spy } = makeStore(memoryStorage({ 'ginger.gpsGranted': '1' }));
        const resumed = store.resumeGps();
        store.selectPlace({ name: '', latitude: 10, longitude: 20, timezone: 'Africa/Cairo', source: 'custom' });
        settle();
        await resumed;
        expect(spy.watchPosition).not.toHaveBeenCalled();
        expect(store.state).toMatchObject({ gps: 'off', location: { source: 'custom' } });
      });
    }
  });
});
