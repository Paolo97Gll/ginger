// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Connectivity } from '../../src/map/connectivity';

describe('Connectivity', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('goes offline when the probe fails, retries until it succeeds, and stops when destroyed', async () => {
    const fetcher = vi.fn(async (): Promise<{ ok: boolean }> => Promise.reject(new TypeError('down')));
    vi.stubGlobal('fetch', fetcher);
    const onChange = vi.fn();
    const connectivity = new Connectivity('https://tiles.example/', onChange);

    await connectivity.check();
    expect(connectivity.offline).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);

    fetcher.mockResolvedValue({ ok: true });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(connectivity.offline).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);

    fetcher.mockRejectedValue(new TypeError('down'));
    await connectivity.check();
    connectivity.destroy();
    await vi.advanceTimersByTimeAsync(60_000);
    window.dispatchEvent(new Event('online'));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
