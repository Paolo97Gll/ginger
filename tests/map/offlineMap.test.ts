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
  localStorage.clear();
});

describe('OfflineMapStore', () => {
  it('does not retry a failed download until asked, then resumes from the finished chunks', async () => {
    const storage = new MemoryStorage();
    const store = new OfflineMapStore(storage);
    serve('a', ['/map/w-a.part1']);
    await store.start();
    expect(store.state).toMatchObject({ status: 'idle', failure: 'new', archive: null });
    store.dismissFailure();

    const requests = serve('a');
    const next = new OfflineMapStore(storage);
    await next.start();
    expect(requests).toEqual([]);
    expect(next.state.failure).toBe('closed');

    await next.sync(true);
    expect(requests).toEqual(['/map/manifest.json', '/map/w-a.part1', '/map/r-a.geojson']);
    expect(next.state).toMatchObject({ status: 'ready', failure: null });
    expect(next.state.archive.tiles.size).toBe(6);
  });

  it('flags a failed manifest check only when started by hand', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    const store = new OfflineMapStore(new MemoryStorage());
    await store.start();
    expect(store.state).toMatchObject({ status: 'idle', failure: null });
    await store.sync(true);
    expect(store.state.failure).toBe('new');
  });

  it('does not count errors while the page is being closed', async () => {
    const store = new OfflineMapStore(new MemoryStorage());
    serve('a');
    const server = fetch;
    vi.stubGlobal('fetch', async (path: string) => {
      if (path.endsWith('manifest.json')) return server(path);
      window.dispatchEvent(new Event('pagehide'));
      throw new TypeError('aborted');
    });
    await store.start();
    expect(store.state.failure).toBeNull();
  });

  it('uses the stored map without network and replaces it with a new version', async () => {
    const storage = new MemoryStorage();
    serve('a');
    await new OfflineMapStore(storage).start();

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
