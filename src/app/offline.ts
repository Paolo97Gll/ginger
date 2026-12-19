import { Store, useStore } from './store';

/**
 * Whether the app is cached for offline use. Fed by the service worker registration (`onOfflineReady`), and true
 * from the start when a service worker already controls the page (a later visit).
 */
class OfflineStore extends Store<boolean> {
  constructor() {
    super(typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller));
  }

  markReady(): void {
    if (!this.state) this.set(true);
  }
}

export const offlineStore = new OfflineStore();

/** True when the app can work offline. */
export function useOfflineReady(): boolean {
  return useStore(offlineStore);
}
