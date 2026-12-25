import 'maplibre-gl/dist/maplibre-gl.css';

import {
  addProtocol,
  AttributionControl,
  type GeoJSONSource,
  type LngLat as MapLngLat,
  Map as MapLibre,
  Marker,
  MercatorCoordinate,
  setWorkerUrl,
} from 'maplibre-gl';
// MapLibre 6 loads its worker from a URL: with Vite it must be bundled as one (see the MapLibre installation guide).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { PMTiles } from 'pmtiles';

import type { Settings } from '../app/types';
import type { Language } from '../i18n';
import { Connectivity } from './connectivity';
import type { EclipseGeoJson } from './eclipseGeoJson';
import { type LngLat, nightGeoJson, northCapNight } from './night';
import { type OfflineArchive, offlineMapStore } from './offlineMap';
import { OFFLINE_PROTOCOL, offlineMapStyle } from './offlineStyle';
import { mapStyle, NIGHT_CAP_SOURCE, NIGHT_SOURCE, TILES_SOURCE, TILES_URL } from './style';

setWorkerUrl(workerUrl);

/** The offline archive the protocol reads from. */
let offlineTiles: { version: string; reader: PMTiles; rivers: string } | undefined;

function openArchive({ version, tiles, rivers }: OfflineArchive) {
  if (offlineTiles?.version === version) return offlineTiles;
  if (offlineTiles) URL.revokeObjectURL(offlineTiles.rivers);
  // Read from the Blob, without HTTP Range requests.
  const reader = new PMTiles({
    getKey: () => version,
    getBytes: async (offset, length) => ({ data: await tiles.slice(offset, offset + length).arrayBuffer() }),
  });
  offlineTiles = { version, reader, rivers: URL.createObjectURL(rivers) };
  return offlineTiles;
}

addProtocol(OFFLINE_PROTOCOL, async ({ url }) => {
  const [z, x, y] = url.split('/').slice(-3).map(Number);
  const tile = await offlineTiles.reader.getZxy(z, x, y);
  return { data: tile?.data ?? new ArrayBuffer(0) };
});

/** The faces the offline labels are drawn with must be loaded before the first glyph, latin-extended too. */
function loadFonts(): Promise<unknown> {
  return Promise.all(['400', '700'].map((weight) => document.fonts.load(`${weight} 48px Manrope`, 'aš')));
}

/** A marker on the map. */
export interface MapPin {
  /** `here` is the current place followed by GPS, `place` the current place chosen by hand. */
  kind: 'favorite' | 'selected' | 'here' | 'place';
  longitude: number;
  latitude: number;
  /** Accessible name; a favorite also shows it, with its detail line. */
  name?: string;
  detail?: string;
  color?: string;
  onClick?: () => void;
}

export interface Camera {
  center: LngLat;
  zoom: number;
}

/** The last view, so that coming back to the tab keeps it (in memory only). */
let lastCamera: Camera | undefined;

/**
 * MapLibre's lowest zoom. On the flat map its own constraint raises it to the one at which the world is as tall as the
 * container (the copies of the world fill the width), also after a resize.
 */
const FLAT_MIN_ZOOM = -2;

/** Zoom at which the whole globe fits a box of the given size. */
function globeZoom(width: number, height: number, latitude: number): number {
  const diameter = Math.min(width, height) * 0.94;
  // The camera perspective makes the globe look smaller than its world size by about this much (found by looking).
  const perspective = 1.18;
  return Math.log2((diameter * perspective * Math.PI * Math.cos((latitude * Math.PI) / 180)) / 512);
}

/**
 * Lowest zoom: a globe two thirds as wide as the shorter side of the map. MapLibre takes it at the equator and adjusts
 * it by itself to the latitude of the centre.
 */
function minimumZoom(width: number, height: number): number {
  const radius = Math.min(width, height) / 3;
  // Distance of the camera from the surface, in pixels, with the default field of view.
  const camera = 1.5 * height;
  // The perspective makes a sphere look smaller than it is: this inverts apparent = camera·R / √(camera² + 2·camera·R).
  const sphere = (radius * (radius + Math.hypot(radius, camera))) / camera;
  return Math.max(-2, Math.log2((sphere * 2 * Math.PI) / 512));
}

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The MapLibre map, a globe or flat (Mercator), with the night and the pins. */
export class MapView {
  readonly #map: MapLibre;
  readonly #darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  readonly #resize: ResizeObserver;
  #pins: Marker[] = [];
  #language: Language;
  #time: number;
  #frame = 0;
  /** Where a running {@link flyTo} is heading, so that a padding change does not cut it short. */
  #target: { center: LngLat; zoom: number } | undefined;
  #bottomPadding = 0;
  /** True once a tile has arrived: until then (or without network) the map is plain ocean. */
  #hasTiles = false;
  readonly #connectivity = new Connectivity(TILES_URL, () => this.#switch());
  /** The downloaded map, once it can be drawn. */
  #offline: ReturnType<typeof openArchive> | undefined;
  readonly #eclipse: EclipseGeoJson | undefined;
  readonly #projection: Settings['mapProjection'];
  /** Version of the offline map on screen, `undefined` while the online one is. */
  #shown: string | undefined;
  readonly #unsubscribe: () => void;

  constructor(
    container: HTMLElement,
    options: {
      time: number;
      language: Language;
      centre: LngLat;
      projection: Settings['mapProjection'];
      onTap: (lon: number, lat: number) => void;
      /** An eclipse path to draw: the view then starts on it (or on `camera`) and is not remembered. */
      eclipse?: EclipseGeoJson;
      camera?: Camera;
    },
  ) {
    this.#eclipse = options.eclipse;
    this.#projection = options.projection;
    const flat = options.projection === 'mercator';
    this.#language = options.language;
    this.#time = options.time;
    const bound = this.#eclipse ? 55 : 30;
    const latitude = Math.max(-bound, Math.min(bound, options.centre[1]));
    const camera = options.camera ??
      (this.#eclipse ? undefined : lastCamera) ?? {
        center: [options.centre[0], latitude] as LngLat,
        zoom: flat
          ? FLAT_MIN_ZOOM
          : globeZoom(container.clientWidth, container.clientHeight, latitude) + (this.#eclipse ? 0.5 : 0),
      };
    this.#map = new MapLibre({
      container,
      style: this.#style(),
      ...camera,
      minZoom: flat ? FLAT_MIN_ZOOM : minimumZoom(container.clientWidth, container.clientHeight),
      maxZoom: 18,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    this.#map.touchZoomRotate.disableRotation();
    this.#map.keyboard.disableRotation();
    // Never collapsed: the data providers require the attribution on the map.
    this.#map.addControl(new AttributionControl({ compact: false }));
    this.#map.on('click', (event) => {
      // On the globe a tap on the sky unprojects to the horizon: ignore points that don't project back.
      const back = this.#map.project(event.lngLat);
      if (Math.hypot(back.x - event.point.x, back.y - event.point.y) > 2) return;
      const { lng, lat } = event.lngLat.wrap();
      options.onTap(lng, lat);
    });
    this.#map.on('sourcedata', (event) => {
      if (this.#hasTiles || event.sourceId !== TILES_SOURCE || event.tile?.state !== 'loaded') return;
      this.#hasTiles = true;
      this.#restyle();
    });
    // Tile and font failures (no network) are expected: the map, the night and the pins stay.
    // With a downloaded map, they make it check whether the server is still there.
    this.#map.on('error', () => {
      if (this.#offline && !this.#shown) void this.#connectivity.check();
    });
    this.#map.on('style.load', () => this.#drawNight());

    this.#darkQuery.addEventListener('change', this.#restyle);
    window.addEventListener('online', this.#reload);
    this.#resize = new ResizeObserver(() => {
      // A screen being replaced by the other map reports no size for a moment: there is nothing to fit then.
      if (!container.clientWidth || !container.clientHeight) return;
      this.#map.resize();
      if (!flat) this.#map.setMinZoom(minimumZoom(container.clientWidth, container.clientHeight));
    });
    this.#resize.observe(container);
    this.#unsubscribe = offlineMapStore.subscribe(() => void this.#useArchive());
    void this.#useArchive();
  }

  /** Redraws the night for an instant, at most once per frame. */
  setTime(timeMs: number): void {
    this.#time = timeMs;
    this.#frame ||= requestAnimationFrame(() => {
      this.#frame = 0;
      this.#drawNight();
    });
  }

  setLanguage(language: Language): void {
    if (language === this.#language) return;
    this.#language = language;
    this.#restyle();
  }

  /** Replaces the pins. */
  setPins(pins: MapPin[]): void {
    for (const marker of this.#pins) marker.remove();
    this.#pins = pins.map((pin) => {
      const node = element(pin.onClick ? 'button' : 'div', `map-${pin.kind}`);
      if (pin.kind === 'favorite') {
        const dot = element('span', 'map-pin-dot');
        dot.style.background = pin.color;
        const label = element('span', 'map-pin-label');
        label.append(element('span', 'map-pin-name', pin.name), element('span', 'map-pin-detail', pin.detail));
        node.append(dot, label);
      }
      if (pin.onClick) {
        node.addEventListener('click', (event) => {
          event.stopPropagation();
          pin.onClick();
        });
      }
      // The teardrop of a chosen place points at it with its tip.
      const anchor = pin.kind === 'place' ? 'bottom' : 'center';
      const marker = new Marker({ element: node, anchor, opacityWhenCovered: '0' })
        .setLngLat([pin.longitude, pin.latitude])
        .addTo(this.#map);
      // MapLibre gives every marker a generic label.
      if (pin.name) node.setAttribute('aria-label', pin.detail ? `${pin.name}, ${pin.detail}` : pin.name);
      return marker;
    });
  }

  /** Moves the centre of the map up by half of `bottom` pixels (to keep the crosshair above a panel). */
  setBottomPadding(bottom: number): void {
    if (bottom === this.#bottomPadding) return;
    this.#bottomPadding = bottom;
    this.#map.easeTo({ ...this.#target, padding: { top: 0, right: 0, bottom, left: 0 } });
  }

  zoomIn(): void {
    this.#map.zoomIn();
  }

  zoomOut(): void {
    this.#map.zoomOut();
  }

  /** Current centre as `[longitude, latitude]`. */
  centre(): LngLat {
    const { lng, lat }: MapLngLat = this.#map.getCenter().wrap();
    return [lng, lat];
  }

  /** Calls `listener` with the centre now and whenever the map moves; returns the function that stops it. */
  watchCentre(listener: (centre: LngLat) => void): () => void {
    const update = () => listener(this.centre());
    update();
    this.#map.on('move', update);
    return () => this.#map.off('move', update);
  }

  /** The current view. */
  camera(): Camera {
    return { center: this.centre(), zoom: this.#map.getZoom() };
  }

  /** Moves to a point, at least at the given zoom. */
  flyTo(centre: LngLat, minZoom = -Infinity): void {
    const target = { center: centre, zoom: Math.max(minZoom, this.#map.getZoom()) };
    this.#map.easeTo(target);
    this.#target = target;
    this.#map.once('moveend', () => (this.#target = undefined));
  }

  /** Pans so that a point is not hidden below the given height (a card covering the bottom of the map). */
  reveal(point: LngLat, coveredFrom: number): void {
    // The flat map repeats the world: take the copy of the point nearest to the centre.
    const turns = Math.round((this.#map.getCenter().lng - point[0]) / 360);
    const { x, y } = this.#map.project([point[0] + 360 * turns, point[1]]);
    if (y > coveredFrom - 32) {
      if (this.#projection === 'mercator') this.#raise(point, coveredFrom / 2);
      else this.#map.panBy([0, y - coveredFrom / 2]);
    } else if (x < 0 || x > this.#map.getContainer().clientWidth) this.flyTo(point);
  }

  /**
   * Moves a point of the flat map to a height in pixels. The map does not scroll past the south edge of the world, so
   * it zooms in until there is enough of it below the point.
   */
  #raise(point: LngLat, y: number): void {
    const height = this.#map.getContainer().clientHeight;
    const below = 1 - MercatorCoordinate.fromLngLat(point).y;
    const zoom = Math.max(this.#map.getZoom(), Math.log2((height - y) / below / 512));
    this.#map.easeTo({ center: point, zoom, offset: [0, y - height / 2] });
  }

  destroy(): void {
    if (!this.#eclipse) lastCamera = this.camera();
    cancelAnimationFrame(this.#frame);
    this.#unsubscribe();
    this.#connectivity.destroy();
    this.#resize.disconnect();
    this.#darkQuery.removeEventListener('change', this.#restyle);
    window.removeEventListener('online', this.#reload);
    this.#map.remove();
  }

  #style() {
    if (this.#shown) {
      return offlineMapStyle({
        dark: this.#darkQuery.matches,
        language: this.#language,
        night: nightGeoJson(this.#time),
        version: this.#offline.version,
        rivers: this.#offline.rivers,
        eclipse: this.#eclipse,
        projection: this.#projection,
      });
    }
    return mapStyle({
      dark: this.#darkQuery.matches,
      language: this.#language,
      hasTiles: this.#hasTiles,
      night: nightGeoJson(this.#time),
      eclipse: this.#eclipse,
      projection: this.#projection,
    });
  }

  #restyle = (): void => {
    this.#map.setStyle(this.#style());
  };

  /** The network is back: a style that could not load its tiles is loaded again from scratch. */
  #reload = (): void => {
    if (!this.#hasTiles && !this.#shown) this.#map.setStyle(this.#style(), { diff: false });
  };

  /** Takes the downloaded map when there is one (or a newer one). */
  async #useArchive(): Promise<void> {
    const { archive } = offlineMapStore.state;
    if (!archive || archive.version === this.#offline?.version) return;
    await loadFonts().catch(() => {});
    this.#offline = openArchive(archive);
    this.#switch();
    void this.#connectivity.check();
  }

  /** Puts on screen the online or the offline map, whichever can be used. */
  #switch(): void {
    const version = this.#connectivity.offline ? this.#offline?.version : undefined;
    if (version === this.#shown) return;
    this.#shown = version;
    this.#hasTiles = false;
    this.#map.setStyle(this.#style(), { diff: false });
  }

  #drawNight(): void {
    const night = nightGeoJson(this.#time);
    this.#map.getSource<GeoJSONSource>(NIGHT_SOURCE)?.setData(night);
    this.#map.getSource<GeoJSONSource>(NIGHT_CAP_SOURCE)?.setData(northCapNight(night));
  }
}
