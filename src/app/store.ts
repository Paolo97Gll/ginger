import { useEffect, useState } from 'preact/hooks';

/** Minimal observable state holder shared by the location and settings stores. */
export class Store<T> {
  #state: T;
  readonly #listeners = new Set<() => void>();

  constructor(initial: T) {
    this.#state = initial;
  }

  get state(): T {
    return this.#state;
  }

  /** Replaces the state and notifies the subscribers. */
  protected set(state: T): void {
    this.#state = state;
    for (const listener of [...this.#listeners]) listener();
  }

  /** Registers a listener; returns the function that removes it. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

/** Re-renders the component when the store changes (and unsubscribes on unmount). */
export function useStore<T>(store: Store<T>): T {
  const [, setVersion] = useState(0);
  useEffect(() => {
    // The state may have changed between render and effect.
    const unsubscribe = store.subscribe(() => setVersion((v) => v + 1));
    setVersion((v) => v + 1);
    return unsubscribe;
  }, [store]);
  return store.state;
}
