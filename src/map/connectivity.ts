const PROBE_TIMEOUT_MS = 8000;
const RECHECK_MS = 30_000;

/**
 * Whether the online map can be used. The browser's own flag only knows about the network interface, so a small request
 * to the tile server decides; while it fails, it is repeated.
 */
export class Connectivity {
  readonly #url: string;
  readonly #onChange: () => void;
  #offline = !navigator.onLine;
  #probing = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #destroyed = false;

  constructor(url: string, onChange: () => void) {
    this.#url = url;
    this.#onChange = onChange;
    window.addEventListener('online', this.check);
    window.addEventListener('offline', this.check);
  }

  get offline(): boolean {
    return this.#offline;
  }

  check = async (): Promise<void> => {
    if (!navigator.onLine) {
      this.#set(true);
      return;
    }
    if (this.#probing) return;
    this.#probing = true;
    let reachable = false;
    try {
      reachable = (await fetch(this.#url, { cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })).ok;
    } catch {
      // Not reachable.
    }
    this.#probing = false;
    this.#set(!reachable || !navigator.onLine);
  };

  destroy(): void {
    this.#destroyed = true;
    clearTimeout(this.#timer);
    window.removeEventListener('online', this.check);
    window.removeEventListener('offline', this.check);
  }

  #set(offline: boolean): void {
    if (this.#destroyed) return;
    clearTimeout(this.#timer);
    // Without a network interface the `online` event tells when to try again.
    if (offline && navigator.onLine) this.#timer = setTimeout(() => void this.check(), RECHECK_MS);
    if (offline === this.#offline) return;
    this.#offline = offline;
    this.#onChange();
  }
}
