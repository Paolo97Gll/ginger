// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Clock } from '../../src/app/clock';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

const stops: (() => void)[] = [];

/** Subscribes and remembers how to unsubscribe, so listeners never leak between tests. */
function subscribe(clock: Clock, listener: (now: number) => void) {
  const stop = clock.subscribe(listener);
  stops.push(stop);
  return stop;
}

describe('Clock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10_250);
  });

  afterEach(() => {
    stops.splice(0).forEach((stop) => stop());
    setHidden(false);
    vi.useRealTimers();
  });

  it('ticks on full-second boundaries with the current time', () => {
    const clock = new Clock();
    const seen: number[] = [];
    subscribe(clock, (now) => seen.push(now));
    vi.advanceTimersByTime(749);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual([11_000]);
    vi.advanceTimersByTime(2000);
    expect(seen).toEqual([11_000, 12_000, 13_000]);
  });

  it('always reports the current time, also after the system time jumps', () => {
    const seen: number[] = [];
    subscribe(new Clock(), (now) => seen.push(now));
    vi.advanceTimersByTime(750);
    vi.setSystemTime(500_400);
    vi.advanceTimersByTime(1000);
    expect(seen.at(-1)).toBe(Date.now());
    expect(seen.at(-1) % 1000).toBe(400);
  });

  it('uses a single timer for any number of listeners and stops when the last one leaves', () => {
    const clock = new Clock();
    const a = vi.fn();
    const b = vi.fn();
    const stopA = subscribe(clock, a);
    const stopB = subscribe(clock, b);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(750);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    stopA();
    expect(vi.getTimerCount()).toBe(1);
    stopB();
    expect(vi.getTimerCount()).toBe(0);
    expect(clock.running).toBe(false);
  });

  it('pauses while the page is hidden and resumes with an immediate tick', () => {
    const clock = new Clock();
    const listener = vi.fn();
    subscribe(clock, listener);
    setHidden(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(listener).not.toHaveBeenCalled();
    setHidden(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(Date.now());
    expect(vi.getTimerCount()).toBe(1);
  });
});
