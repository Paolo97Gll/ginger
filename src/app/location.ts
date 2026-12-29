import type { City } from '../data/cities/cities';
import { isValidTimeZone } from '../engine';
import { haversineKm } from '../engine/geo';
import { nearestCity } from './cities';
import { placeAt } from './coordinates';
import { deviceStorage, trySave } from './storage';
import { Store, useStore } from './store';
import type { Location } from './types';

const LOCATION_KEY = 'ginger.location';
const GPS_KEY = 'ginger.gpsGranted';
/** A GPS fix replaces the place only when it moved more than this (avoids recomputing for jitter). */
export const MOVE_THRESHOLD_M = 1000;

/** Why the GPS is not delivering a position. */
export type GpsStatus = 'off' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error';

/** State of the location store. */
export interface LocationState {
  location: Location | null;
  gps: GpsStatus;
  /** Accuracy in metres of the latest GPS fix; kept out of the stored place, so it is never stale across sessions. */
  accuracy?: number;
}

/** Loaders of the data modules that must stay out of the initial bundle; injectable for tests. */
export interface LocationDeps {
  storage?: Storage;
  geolocation?: () => Geolocation | undefined;
  timezoneAt?: (lat: number, lon: number) => Promise<string>;
  nearestCity?: (lat: number, lon: number, maxKm: number) => Promise<{ city: City } | null>;
}

/** Great-circle distance in metres. */
export const distanceMetres = (lat1: number, lon1: number, lat2: number, lon2: number): number =>
  haversineKm(lat1, lon1, lat2, lon2) * 1000;

/** The place of a dataset city. */
export function cityPlace(city: City): Location {
  return {
    name: city.name,
    nameIt: city.nameIt ?? undefined,
    latitude: city.lat,
    longitude: city.lon,
    elevation: city.elevation ?? undefined,
    timezone: city.timezone,
    source: 'city',
  };
}

/** Checks a value read from storage: the place when it is well formed and its time zone is known here, else null. */
export function parseLocation(stored: unknown): Location | null {
  const place = stored as Location | null;
  const valid =
    place &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    typeof place.timezone === 'string' &&
    isValidTimeZone(place.timezone) &&
    typeof place.name === 'string' &&
    (place.source === 'gps' || place.source === 'city' || place.source === 'custom');
  return valid ? place : null;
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
    const location = LocationStore.#load(storage);
    // `locating` until resumeGps has run, so a GPS place is not announced as stale at launch.
    const resuming = location?.source === 'gps' && storage.getItem(GPS_KEY) === '1';
    super({ location, gps: resuming ? 'locating' : 'off' });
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
    let status: PermissionStatus | undefined;
    try {
      status = await navigator.permissions?.query({ name: 'geolocation' });
    } catch {
      // Permissions API not available for geolocation: try anyway, errors fall back to the gesture state.
    }
    // The user chose a place while the query was pending.
    if (this.#deps.storage.getItem(GPS_KEY) !== '1') return;
    if (status && status.state !== 'granted') {
      if (status.state === 'denied') this.set({ ...this.state, gps: 'denied' });
      // Waiting for a gesture, unless a watch is already running.
      else if (this.#watchId === undefined) this.set({ ...this.state, gps: 'off' });
      return;
    }
    this.startGps();
  }

  /**
   * Uses a city of the dataset as the place and stops following the GPS. A city whose time zone this browser doesn't
   * know (older Intl data) is ignored: rendering it would throw.
   */
  selectCity(city: City): void {
    this.selectPlace(cityPlace(city));
  }

  /** Uses any non-GPS place (a city, a favorite, a search result, typed coordinates) and stops following the GPS. */
  selectPlace(place: Location): void {
    if (!isValidTimeZone(place.timezone)) return;
    this.#stopWatch();
    this.#token++;
    this.#deps.storage.removeItem(GPS_KEY);
    this.#publish(place, 'off');
  }

  async #onPosition(position: GeolocationPosition): Promise<void> {
    const { latitude, longitude, altitude } = position.coords;
    const accuracy = Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : undefined;
    trySave(this.#deps.storage, GPS_KEY, '1');
    const current = this.state.location;
    const moved =
      !current ||
      current.source !== 'gps' ||
      distanceMetres(current.latitude, current.longitude, latitude, longitude) > MOVE_THRESHOLD_M;
    if (!moved) {
      // Back at the shown place: a lookup still pending for a farther fix is obsolete.
      this.#token++;
      if (this.state.gps !== 'active' || this.state.accuracy !== accuracy)
        this.set({ ...this.state, gps: 'active', accuracy });
      return;
    }
    const token = ++this.#token;
    let place: Location;
    try {
      place = await placeAt({ latitude, longitude }, '', this.#deps);
    } catch {
      if (token === this.#token) this.set({ ...this.state, gps: 'error' });
      return;
    }
    if (token !== this.#token) return;
    const elevation = Number.isFinite(altitude) ? altitude : place.elevation;
    this.#publish({ ...place, elevation, source: 'gps' }, 'active', accuracy);
  }

  #onError(error: GeolocationPositionError): void {
    // PERMISSION_DENIED = 1, POSITION_UNAVAILABLE = 2, TIMEOUT = 3
    if (error.code === 1) {
      this.#stopWatch();
      this.#deps.storage.removeItem(GPS_KEY);
      this.set({ location: this.state.location, gps: 'denied' });
    } else if (this.state.gps !== 'active') {
      this.set({ ...this.state, gps: 'unavailable' });
    }
  }

  #stopWatch(): void {
    if (this.#watchId !== undefined) this.#deps.geolocation()?.clearWatch(this.#watchId);
    this.#watchId = undefined;
  }

  #publish(location: Location, gps: GpsStatus, accuracy?: number): void {
    trySave(this.#deps.storage, LOCATION_KEY, JSON.stringify(location));
    this.set({ location, gps, accuracy });
  }

  static #load(storage: Storage): Location | null {
    try {
      return parseLocation(JSON.parse(storage.getItem(LOCATION_KEY)));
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
