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

/**
 * Reloads the page for a service worker update, but not under a live eclipse screen (the reload would lose the
 * unlocked audio): there it waits until the user leaves it.
 */
export function reloadWhenNotLive(reload: () => void = () => location.reload()): void {
  if (location.hash.endsWith('/live')) addEventListener('hashchange', () => reloadWhenNotLive(reload), { once: true });
  else reload();
}
