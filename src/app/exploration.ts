import { localDateOf } from '../engine';
import { Store, useStore } from './store';
import { type Exploration, sameDate } from './today';

/**
 * The day and time being explored, shared by Today and the map; null follows the clock (the date rolls over at midnight
 * by itself). It is kept in memory only.
 */
export class ExplorationStore extends Store<Exploration | null> {
  constructor() {
    super(null);
  }

  /** Explores a day and time of a place. Going back to today with the time never touched follows the clock again. */
  explore(next: Exploration, timeZone: string): void {
    this.set(!next.timeTouched && sameDate(next.date, localDateOf(Date.now(), timeZone)) ? null : next);
  }

  /** Back to the live clock. */
  leave(): void {
    this.set(null);
  }
}

/** The app-wide exploration store. */
export const explorationStore = new ExplorationStore();

/** Current exploration, re-rendering on change. */
export function useExploration(): Exploration | null {
  return useStore(explorationStore);
}
