// What the app keeps on the device, as far as the browser lets it be measured.

/** Bytes of the app and its data in the service worker precache; undefined when there is none (dev server). */
export async function appCacheSize(): Promise<number | undefined> {
  try {
    let total = 0;
    for (const name of await caches.keys()) {
      if (!name.includes('precache')) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) total += (await (await cache.match(request)).blob()).size;
    }
    return total || undefined;
  } catch {
    return undefined;
  }
}

/** Bytes the browser reports for the whole app; undefined when unsupported. */
export async function deviceUsage(): Promise<number | undefined> {
  try {
    return (await navigator.storage.estimate()).usage;
  } catch {
    return undefined;
  }
}
