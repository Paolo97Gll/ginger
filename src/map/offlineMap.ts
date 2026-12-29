// The offline world map: downloaded in the background from app startup, kept in Cache Storage. No MapLibre imports
// here: this module is part of the entry bundle.
import { deviceStorage } from '../app/storage';
import { Store } from '../app/store';

/** Folder of the map files (built by `pnpm map`, not part of the precache). */
const BASE = '/map/';
const MANIFEST = `${BASE}manifest.json`;
/** Stored copy of the manifest of the map that is complete on the device. */
const INSTALLED = `${BASE}installed.json`;
/** Device storage record of a failed download: nothing is retried until a manual start. */
const FAILURE_KEY = 'ginger.mapDownload';

/** `new`: to be told to the user; `closed`: the banner was dismissed. */
type Failure = 'new' | 'closed' | null;

interface MapFile {
  file: string;
  size: number;
}

/** What `scripts/map/build-map.mjs` writes: the PMTiles archive in byte chunks, and the rivers. */
export interface MapManifest {
  version: string;
  parts: MapFile[];
  rivers: MapFile;
}

/** The map ready to be read. */
export interface OfflineArchive {
  version: string;
  /** The PMTiles archive, its chunks joined. */
  tiles: Blob;
  /** GeoJSON of the main rivers. */
  rivers: Blob;
}

export interface OfflineMapState {
  /** `unavailable`: the server has no map (or the browser cannot keep it). */
  status: 'idle' | 'unavailable' | 'downloading' | 'ready';
  /** The last download attempt failed. */
  failure: Failure;
  /** Bytes of the download in progress. */
  done: number;
  total: number;
  /** The last complete map, also while a newer one is being downloaded. */
  archive: OfflineArchive | null;
}

/** Where the files are kept, by path. */
export interface MapStorage {
  get(path: string): Promise<Blob | undefined>;
  put(path: string, data: Blob): Promise<void>;
  paths(): Promise<string[]>;
  delete(path: string): Promise<void>;
}

/** Cache Storage, which only exists in secure contexts. */
export class CacheMapStorage implements MapStorage {
  static readonly #NAME = 'ginger-map';

  #open(): Promise<Cache> {
    return caches.open(CacheMapStorage.#NAME);
  }

  async get(path: string): Promise<Blob | undefined> {
    return (await (await this.#open()).match(path))?.blob();
  }

  async put(path: string, data: Blob): Promise<void> {
    await (await this.#open()).put(path, new Response(data));
  }

  async paths(): Promise<string[]> {
    return (await (await this.#open()).keys()).map((request) => new URL(request.url).pathname);
  }

  async delete(path: string): Promise<void> {
    await (await this.#open()).delete(path);
  }
}

const files = (manifest: MapManifest) => [...manifest.parts, manifest.rivers];

function isManifest(value: unknown): value is MapManifest {
  const manifest = value as MapManifest;
  const isFile = (f: MapFile) => typeof f?.file === 'string' && f.size > 0;
  return (
    typeof manifest?.version === 'string' &&
    Array.isArray(manifest.parts) &&
    manifest.parts.length > 0 &&
    manifest.parts.every(isFile) &&
    isFile(manifest.rivers)
  );
}

/** Downloads the offline map, resuming from the chunks already stored, and tells how far it is. */
export class OfflineMapStore extends Store<OfflineMapState> {
  readonly #storage: MapStorage | null;
  readonly #record: Storage;
  #running = false;
  /** The page is being closed or reloaded: errors from here on are not failures. */
  #leaving = false;

  constructor(storage: MapStorage | null, record: Storage = deviceStorage()) {
    const stored = record.getItem(FAILURE_KEY);
    super({
      status: 'idle',
      done: 0,
      total: 0,
      archive: null,
      failure: stored === 'new' || stored === 'closed' ? stored : null,
    });
    this.#storage = storage;
    this.#record = record;
  }

  /** Loads the map already on the device, then downloads what is missing (unless an earlier attempt failed). */
  async start(): Promise<void> {
    if (!this.#storage) {
      this.#update({ status: 'unavailable' });
      return;
    }
    window.addEventListener('pagehide', () => (this.#leaving = true));
    window.addEventListener('pageshow', () => (this.#leaving = false));
    try {
      const installed = await this.#storage.get(INSTALLED);
      const manifest: unknown = installed && JSON.parse(await installed.text());
      if (isManifest(manifest)) {
        const archive = await this.#archive(manifest);
        if (archive) this.#update({ status: 'ready', archive });
      }
    } catch {
      // An unreadable record is downloaded again.
    }
    await this.sync();
  }

  /**
   * Compares the map on the device with the one on the server and downloads the missing files. After a failed download
   * only a `manual` call does anything.
   */
  async sync(manual = false): Promise<void> {
    if (this.#running || !this.#storage || (this.state.failure && !manual)) return;
    this.#running = true;
    if (manual) this.#setFailure(null);
    try {
      await this.#download();
    } catch {
      // A manifest check that fails at startup downloaded nothing: the next start checks again.
      const failed = !this.#leaving && (manual || this.state.status === 'downloading');
      this.#update({ status: this.state.archive ? 'ready' : 'idle', done: 0, total: 0 });
      if (failed) this.#setFailure('new');
    } finally {
      this.#running = false;
    }
  }

  /** Closes the failure banner until the next failure. */
  dismissFailure(): void {
    this.#setFailure('closed');
  }

  #setFailure(failure: Failure): void {
    this.#update({ failure });
    try {
      if (failure) this.#record.setItem(FAILURE_KEY, failure);
      else this.#record.removeItem(FAILURE_KEY);
    } catch {
      // Device storage full: the failure is remembered for this session only.
    }
  }

  async #download(): Promise<void> {
    const manifest = await this.#manifest();
    const idle = this.state.archive ? 'ready' : 'unavailable';
    if (!manifest) {
      this.#update({ status: idle, done: 0, total: 0 });
      return;
    }
    if (manifest.version === this.state.archive?.version) {
      this.#update({ status: 'ready', done: 0, total: 0 });
      return;
    }
    // Without this the browser may evict the map when the device runs short of space.
    void navigator.storage?.persist?.().catch(() => false);
    const stored = new Set(await this.#storage.paths());
    const all = files(manifest);
    const missing = all.filter(({ file }) => !stored.has(BASE + file));
    const total = all.reduce((sum, { size }) => sum + size, 0);
    let done = total - missing.reduce((sum, { size }) => sum + size, 0);
    this.#update({ status: 'downloading', done, total });
    for (const file of missing) {
      const data = await this.#fetchFile(file, (bytes) => this.#update({ done: done + bytes }));
      await this.#storage.put(BASE + file.file, data);
      done += file.size;
      this.#update({ done });
    }
    const archive = await this.#archive(manifest);
    if (!archive) throw new Error('Incomplete map');
    await this.#storage.put(INSTALLED, new Blob([JSON.stringify(manifest)]));
    const keep = new Set([INSTALLED, ...all.map(({ file }) => BASE + file)]);
    for (const path of await this.#storage.paths()) if (!keep.has(path)) await this.#storage.delete(path);
    this.#update({ status: 'ready', done: 0, total: 0, archive });
  }

  /** The manifest on the server, `null` if there is none; rejects when the server cannot be reached. */
  async #manifest(): Promise<MapManifest | null> {
    const response = await fetch(MANIFEST, { cache: 'no-store' });
    if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
    if (!response.ok) return null;
    // A server without the map answers with the app page.
    const value: unknown = await response.json().catch((): unknown => null);
    return isManifest(value) ? value : null;
  }

  async #fetchFile({ file, size }: MapFile, progress: (bytes: number) => void): Promise<Blob> {
    const response = await fetch(BASE + file, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    let shown = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as Uint8Array<ArrayBuffer>);
      bytes += value.length;
      // Not at every packet: each update redraws the progress bar.
      if (bytes - shown > size / 100) progress((shown = bytes));
    }
    if (bytes !== size) throw new Error(`Wrong size: ${file}`);
    return new Blob(chunks);
  }

  /** Joins the stored files, or `null` if any is missing. */
  async #archive(manifest: MapManifest): Promise<OfflineArchive | null> {
    const blobs = await Promise.all(files(manifest).map(({ file }) => this.#storage.get(BASE + file)));
    if (blobs.some((blob, i) => blob?.size !== files(manifest)[i].size)) return null;
    return { version: manifest.version, rivers: blobs.pop(), tiles: new Blob(blobs) };
  }

  #update(change: Partial<OfflineMapState>): void {
    this.set({ ...this.state, ...change });
  }
}

export const offlineMapStore = new OfflineMapStore(typeof caches === 'undefined' ? null : new CacheMapStorage());
