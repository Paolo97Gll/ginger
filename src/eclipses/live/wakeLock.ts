import { useEffect, useState } from 'preact/hooks';

/** `active`: the screen is kept on; `unsupported`: no Screen Wake Lock API; `denied`: the browser refused it. */
export type WakeLockStatus = 'active' | 'unsupported' | 'denied';

/**
 * Keeps the screen on while held. The browser drops the lock whenever the page is hidden, so it is requested again
 * when the page becomes visible. Failures are reported through the status, never thrown.
 */
export class WakeLockKeeper {
  #sentinel: WakeLockSentinel | undefined;
  #held = false;
  readonly #onChange: (status: WakeLockStatus) => void;

  constructor(onChange: (status: WakeLockStatus) => void) {
    this.#onChange = onChange;
  }

  /** Requests the lock and keeps it until {@link release}. */
  async acquire(): Promise<void> {
    if (!navigator.wakeLock) {
      this.#onChange('unsupported');
      return;
    }
    this.#held = true;
    document.addEventListener('visibilitychange', this.#onVisibility);
    await this.#request();
  }

  /** Releases the lock and stops re-acquiring it. */
  release(): void {
    this.#held = false;
    document.removeEventListener('visibilitychange', this.#onVisibility);
    const sentinel = this.#sentinel;
    this.#sentinel = undefined;
    void sentinel?.release().catch((): void => undefined);
  }

  #onVisibility = (): void => {
    if (this.#held && !document.hidden && !this.#sentinel) void this.#request();
  };

  async #request(): Promise<void> {
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!this.#held) {
        void sentinel.release().catch((): void => undefined);
        return;
      }
      this.#sentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (this.#sentinel !== sentinel) return;
        this.#sentinel = undefined;
        // Dropped by the browser under a visible page (low battery): the screen is no longer kept on.
        if (!document.hidden) this.#onChange('denied');
      });
      this.#onChange('active');
    } catch {
      this.#onChange('denied');
    }
  }
}

/** Keeps the screen on while the component is mounted; returns the outcome. */
export function useWakeLock(): WakeLockStatus {
  const [status, setStatus] = useState<WakeLockStatus>('active');
  useEffect(() => {
    const keeper = new WakeLockKeeper(setStatus);
    void keeper.acquire();
    return () => keeper.release();
  }, []);
  return status;
}
