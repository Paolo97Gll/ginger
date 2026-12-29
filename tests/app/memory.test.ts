import { afterEach, describe, expect, it, vi } from 'vitest';

import { appCacheSize } from '../../src/app/memory';
import { formatBytes } from '../../src/format';

afterEach(() => vi.unstubAllGlobals());

describe('memory', () => {
  it('sums the precache responses only', async () => {
    const cache = { keys: async () => ['a', 'b'], match: async (key: string) => new Response(key.repeat(3)) };
    vi.stubGlobal('caches', { keys: async () => ['workbox-precache-v2', 'ginger-map'], open: async () => cache });
    expect(await appCacheSize()).toBe(6);
    vi.stubGlobal('caches', { keys: async (): Promise<string[]> => [] });
    expect(await appCacheSize()).toBeUndefined();
  });

  it('formats sizes in the UI language', () => {
    expect(formatBytes(45_300_000, 'en')).toBe('45.3 MB');
    expect(formatBytes(45_300_000, 'it')).toBe('45,3 MB');
    expect(formatBytes(undefined, 'en')).toBe('—');
  });
});
