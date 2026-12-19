import type { City } from '../data/cities/cities';
import { nearestCity } from './cities';
import { deviceStorage } from './storage';
import { Store, useStore } from './store';
import type { Location } from './types';

const LOCATION_KEY = 'ginger.location';
const GPS_KEY = 'ginger.gpsGranted';
/** A GPS fix replaces the place only when it moved more than this (avoids recomputing for jitter). */
export const MOVE_THRESHOLD_M = 1000;
/** Radius used to name a GPS place after the nearest city, and to borrow its elevation. */
const NEAREST_CITY_KM = 50;
const EARTH_RADIUS_M = 6_371_008.8;

/** Why the GPS is not delivering a position. */
export type GpsStatus = 'off' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error';

/** State of the location store. */
export interface LocationState {
  location: Location | null;
  gps: GpsStatus;
}

/** Loaders of the data modules that must stay out of the initial bundle; injectable for tests. */
export interface LocationDeps {
  storage?: Storage;
  geolocation?: () => Geolocation | undefined;
  timezoneAt?: (lat: number, lon: number) => Promise<string>;
  nearestCity?: (lat: number, lon: number, maxKm: number) => Promise<{ city: City } | null>;
}

/** Great-circle distance in metres. */
export function distanceMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Current place of the app, persisted on the device only.
 *
 * GPS is started only from a user gesture the first time (`startGps`, an iOS requirement); on later launches
 * `resumeGps` restarts it by itself when the user granted it before, and falls back to the gesture state otherwise.
 * For a GPS place `Location.name` holds the nearest city name ("" when none within 50 km): the UI composes
 * "Near <city>" or a generic label.
 */
export class LocationStore extends Store<LocationState> {
  readonly #deps: Required<LocationDeps>;
  #watchId: number | undefined;
  #token = 0;

  constructor(deps: LocationDeps = {}) {
    const storage = deps.storage ?? deviceStorage();
    super({ location: LocationStore.#load(storage), gps: 'off' });
    this.#deps = {
      storage,
      geolocation: deps.geolocation ?? (() => (typeof navigator === 'undefined' ? undefined : navigator.geolocation)),
      timezoneAt: deps.timezoneAt ?? (async (lat, lon) => (await import('../data/timezone')).timezoneAt(lat, lon)),
      nearestCity: deps.nearestCity ?? nearestCity,
    };
  }

  /** Starts following the device position. Call it from a click handler. */
  startGps(): void {
    this.#stopWatch();
    const geo = this.#deps.geolocation();
    if (!geo) {
      this.set({ ...this.state, gps: 'unavailable' });
      return;
    }
    this.set({ ...this.state, gps: 'locating' });
    this.#watchId = geo.watchPosition(
      (position) => void this.#onPosition(position),
      (error) => this.#onError(error),
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 20_000 },
    );
  }

  /** Restarts the GPS at launch if the user granted it earlier; never prompts when the permission is not granted. */
  async resumeGps(): Promise<void> {
    if (this.#deps.storage.getItem(GPS_KEY) !== '1') return;
    try {
      const status = await navigator.permissions?.query({ name: 'geolocation' });
      if (status && status.state !== 'granted') {
        if (status.state === 'denied') this.set({ ...this.state, gps: 'denied' });
        return;
      }
    } catch {
      // Permissions API not available for geolocation: try anyway, errors fall back to the gesture state.
    }
    this.startGps();
  }

  /** Uses a city of the dataset as the place and stops following the GPS. */
  selectCity(city: City): void {
    this.#stopWatch();
    this.#token++;
    this.#deps.storage.removeItem(GPS_KEY);
    this.#publish(
      {
        name: city.name,
        nameIt: city.nameIt ?? undefined,
        latitude: city.lat,
        longitude: city.lon,
        elevation: city.elevation ?? undefined,
        timezone: city.timezone,
        source: 'city',
      },
      'off',
    );
  }

  /** Stops the GPS watch (listeners are removed; nothing keeps running). */
  stopGps(): void {
    this.#stopWatch();
    this.set({ ...this.state, gps: 'off' });
  }

  async #onPosition(position: GeolocationPosition): Promise<void> {
    const { latitude, longitude, altitude } = position.coords;
    this.#deps.storage.setItem(GPS_KEY, '1');
    const current = this.state.location;
    const moved =
      !current ||
      current.source !== 'gps' ||
      distanceMetres(current.latitude, current.longitude, latitude, longitude) > MOVE_THRESHOLD_M;
    if (!moved) {
      if (this.state.gps !== 'active') this.set({ ...this.state, gps: 'active' });
      return;
    }
    const token = ++this.#token;
    let timezone: string;
    let nearest: { city: City } | null;
    try {
      [timezone, nearest] = await Promise.all([
        this.#deps.timezoneAt(latitude, longitude),
        this.#deps.nearestCity(latitude, longitude, NEAREST_CITY_KM).catch((): null => null),
      ]);
    } catch {
      if (token === this.#token) this.set({ ...this.state, gps: 'error' });
      return;
    }
    if (token !== this.#token) return;
    const elevation =
      Number.isFinite(altitude) && altitude !== null ? altitude : (nearest?.city.elevation ?? undefined);
    this.#publish(
      {
        name: nearest ? nearest.city.name : '',
        nameIt: nearest?.city.nameIt ?? undefined,
        latitude,
        longitude,
        elevation,
        timezone,
        source: 'gps',
      },
      'active',
    );
  }

  #onError(error: GeolocationPositionError): void {
    // PERMISSION_DENIED = 1, POSITION_UNAVAILABLE = 2, TIMEOUT = 3
    if (error.code === 1) {
      this.#stopWatch();
      this.#deps.storage.removeItem(GPS_KEY);
      this.set({ ...this.state, gps: 'denied' });
    } else if (this.state.gps !== 'active') {
      this.set({ ...this.state, gps: 'unavailable' });
    }
  }

  #stopWatch(): void {
    if (this.#watchId !== undefined) this.#deps.geolocation()?.clearWatch(this.#watchId);
    this.#watchId = undefined;
  }

  #publish(location: Location, gps: GpsStatus): void {
    this.#deps.storage.setItem(LOCATION_KEY, JSON.stringify(location));
    this.set({ location, gps });
  }

  static #load(storage: Storage): Location | null {
    try {
      const stored = JSON.parse(storage.getItem(LOCATION_KEY));
      const valid =
        stored &&
        Number.isFinite(stored.latitude) &&
        Number.isFinite(stored.longitude) &&
        typeof stored.timezone === 'string' &&
        typeof stored.name === 'string' &&
        (stored.source === 'gps' || stored.source === 'city');
      return valid ? (stored as Location) : null;
    } catch {
      return null;
    }
  }
}

/** The app-wide location store. */
export const locationStore = new LocationStore();

/** Current location state, re-rendering on change. */
export function useLocationState(): LocationState {
  return useStore(locationStore);
}
