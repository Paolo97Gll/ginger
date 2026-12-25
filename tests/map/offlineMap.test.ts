// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type MapStorage, OfflineMapStore } from '../../src/map/offlineMap';

class MemoryStorage implements MapStorage {
  readonly files = new Map<string, Blob>();
  async get(path: string) {
    return this.files.get(path);
  }
  async put(path: string, data: Blob) {
    this.files.set(path, data);
  }
  async paths() {
    return [...this.files.keys()];
  }
  async delete(path: string) {
    this.files.delete(path);
  }
}

const manifest = (version: string) => ({
  version,
  parts: [
    { file: `w-${version}.part0`, size: 4 },
    { file: `w-${version}.part1`, size: 2 },
  ],
  rivers: { file: `r-${version}.geojson`, size: 2 },
});

/** A server with the given map; files listed in `broken` fail. Returns the requested paths. */
function serve(version: string, broken: string[] = []): string[] {
  const requests: string[] = [];
  const current = manifest(version);
  vi.stubGlobal('fetch', async (path: string) => {
    requests.push(path);
    if (path.endsWith('manifest.json')) return new Response(JSON.stringify(current));
    const file = [...current.parts, current.rivers].find((f) => path === `/map/${f.file}`);
    if (broken.includes(path)) throw new TypeError('network');
    return new Response('x'.repeat(file.size));
  });
  return requests;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('OfflineMapStore', () => {
  it('resumes an interrupted download from the finished chunks', async () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const store = new OfflineMapStore(storage);
    serve('a', ['/map/w-a.part1']);
    await store.start();
    expect(store.state).toMatchObject({ status: 'waiting', done: 4, total: 8, archive: null });

    const requests = serve('a');
    await store.sync();
    expect(requests).toEqual(['/map/manifest.json', '/map/w-a.part1', '/map/r-a.geojson']);
    expect(store.state.status).toBe('ready');
    expect(store.state.archive.tiles.size).toBe(6);
  });

  it('uses the stored map without network and replaces it with a new version', async () => {
    const storage = new MemoryStorage();
    serve('a');
    await new OfflineMapStore(storage).start();

    vi.useFakeTimers();
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('offline')));
    const offline = new OfflineMapStore(storage);
    await offline.start();
    expect(offline.state).toMatchObject({ status: 'ready', archive: { version: 'a' } });

    serve('b');
    await offline.sync();
    expect(offline.state.archive.version).toBe('b');
    expect((await storage.paths()).filter((path) => path.includes('-a.'))).toEqual([]);
  });

  it('does nothing when the server has no map', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!doctype html>'));
    const store = new OfflineMapStore(new MemoryStorage());
    await store.start();
    expect(store.state).toMatchObject({ status: 'unavailable', total: 0 });
  });
});
