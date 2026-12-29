// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WakeLockKeeper, type WakeLockStatus } from '../../src/eclipses/live/wakeLock';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

/** A fake sentinel that can be released by the "browser" too. */
function makeSentinel() {
  const listeners: (() => void)[] = [];
  return {
    release: vi.fn(async () => undefined),
    addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
    dropByBrowser() {
      listeners.forEach((listener) => listener());
    },
  };
}

function mockWakeLock(request: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: vi.fn(request) } });
  return (navigator as unknown as { wakeLock: { request: ReturnType<typeof vi.fn> } }).wakeLock.request;
}

describe('WakeLockKeeper', () => {
  afterEach(() => {
    setHidden(false);
    Reflect.deleteProperty(navigator, 'wakeLock');
  });

  it('acquires on enter and releases on leave', async () => {
    const sentinel = makeSentinel();
    const request = mockWakeLock(async () => sentinel);
    const status: WakeLockStatus[] = [];
    const keeper = new WakeLockKeeper((s) => status.push(s));
    await keeper.acquire();
    expect(request).toHaveBeenCalledWith('screen');
    expect(status).toEqual(['active']);
    keeper.release();
    expect(sentinel.release).toHaveBeenCalledTimes(1);
  });

  it('acquires again when the page becomes visible after the browser dropped the lock', async () => {
    const first = makeSentinel();
    const second = makeSentinel();
    const sentinels = [first, second];
    const request = mockWakeLock(async () => sentinels.shift());
    const keeper = new WakeLockKeeper(() => undefined);
    await keeper.acquire();
    setHidden(true);
    first.dropByBrowser();
    setHidden(false);
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    keeper.release();
    expect(second.release).toHaveBeenCalledTimes(1);
  });

  it('does not re-acquire after release', async () => {
    const sentinel = makeSentinel();
    const request = mockWakeLock(async () => sentinel);
    const keeper = new WakeLockKeeper(() => undefined);
    await keeper.acquire();
    keeper.release();
    sentinel.dropByBrowser();
    setHidden(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('reports a lock dropped by the browser only while the page is visible', async () => {
    const first = makeSentinel();
    const second = makeSentinel();
    const sentinels = [first, second];
    mockWakeLock(async () => sentinels.shift());
    const status: WakeLockStatus[] = [];
    const keeper = new WakeLockKeeper((s) => status.push(s));
    await keeper.acquire();
    setHidden(true);
    first.dropByBrowser();
    expect(status).toEqual(['active']);
    setHidden(false);
    await vi.waitFor(() => expect(status).toEqual(['active', 'active']));
    second.dropByBrowser();
    expect(status).toEqual(['active', 'active', 'denied']);
    keeper.release();
  });

  it('reports unsupported browsers', async () => {
    const status: WakeLockStatus[] = [];
    await new WakeLockKeeper((s) => status.push(s)).acquire();
    expect(status).toEqual(['unsupported']);
  });

  it('reports a refusal', async () => {
    mockWakeLock(async () => {
      throw new Error('NotAllowedError');
    });
    const status: WakeLockStatus[] = [];
    await new WakeLockKeeper((s) => status.push(s)).acquire();
    expect(status).toEqual(['denied']);
  });
});
