import { useEffect, useRef, useState } from 'preact/hooks';

type Listener = (now: number) => void;

/**
 * The one real-time clock of the app. A single timeout is armed on the next full second (computed from `Date.now()`
 * at every tick, so there is no drift), only while somebody listens and the page is visible. When the page becomes
 * visible again the listeners get an immediate tick. Listeners always receive the current `Date.now()`, never an
 * incremental counter, so values stay right after a suspension or a clock/timezone change.
 */
export class Clock {
  readonly #listeners = new Set<Listener>();
  #timer: ReturnType<typeof setTimeout> | undefined;

  /** Registers a listener (called every second while visible); returns the function that removes it. */
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    if (this.#listeners.size === 1) {
      document.addEventListener('visibilitychange', this.#onVisibility);
      if (!document.hidden) this.#arm();
    }
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) {
        document.removeEventListener('visibilitychange', this.#onVisibility);
        this.#disarm();
      }
    };
  }

  /** True while a timer is pending (for tests). */
  get running(): boolean {
    return this.#timer !== undefined;
  }

  #onVisibility = (): void => {
    this.#disarm();
    if (!document.hidden) {
      this.#emit();
      this.#arm();
    }
  };

  #arm(): void {
    this.#disarm();
    this.#timer = setTimeout(this.#tick, 1000 - (Date.now() % 1000));
  }

  #disarm(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #tick = (): void => {
    this.#timer = undefined;
    this.#emit();
    if (this.#listeners.size > 0 && !document.hidden) this.#arm();
  };

  #emit(): void {
    const now = Date.now();
    for (const listener of [...this.#listeners]) listener(now);
  }
}

/** The shared clock instance. */
export const clock = new Clock();

/**
 * Current time in epoch ms, refreshed from the shared clock. The component re-renders only when the value changes
 * bucket: `periodMs` 1000 for seconds, 10 000 for slowly changing values, 60 000 for minutes.
 */
export function useNow(periodMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  const bucket = useRef(Math.floor(now / periodMs));
  useEffect(() => {
    const sync = (value: number) => {
      const next = Math.floor(value / periodMs);
      if (next === bucket.current) return;
      bucket.current = next;
      setNow(value);
    };
    // Catch up if the time moved between render and effect.
    sync(Date.now());
    return clock.subscribe(sync);
  }, [periodMs]);
  return now;
}

/** Period of the subscription of a frozen (exploring) view: nothing visible depends on the live time. */
const FROZEN_PERIOD_MS = 3_600_000;

/** The instant a view shows: `frozen` when exploring (nothing ticks), otherwise the live clock at `periodMs`. */
export function useInstant(frozen: number | undefined, periodMs: number): number {
  const live = useNow(frozen === undefined ? periodMs : FROZEN_PERIOD_MS);
  return frozen ?? live;
}
