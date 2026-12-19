import type { ContactType, EclipseCircumstances } from '../../eclipse';

/** Kind of sound cue: a beep at a contact, or the short warning 10 seconds before C2 and C3. */
export type CueKind = 'contact' | 'warning';

interface Cue {
  id: string;
  kind: CueKind;
  time: number;
}

const WARNING_MS = 10_000;

/** A cue older than this is never played (the app was in the background, or the clock jumped). */
export const STALE_MS = 3000;

const CONTACTS: ContactType[] = ['c1', 'c2', 'max', 'c3', 'c4'];

/**
 * Decides which sound cues are due at each clock tick: one at every contact that is above the horizon, plus a warning
 * 10 s before the start and the end of the central phase. Each cue fires once, and only if it is at most
 * {@link STALE_MS} old, so resuming from the background never replays the past.
 */
export class CueScheduler {
  readonly #cues: Cue[] = [];
  readonly #fired = new Set<string>();

  constructor(circumstances: EclipseCircumstances) {
    for (const type of CONTACTS) {
      const contact = circumstances[type];
      if (!contact || contact.clamped || !contact.sunUp) continue;
      this.#cues.push({ id: type, kind: 'contact', time: contact.time });
      if (type === 'c2' || type === 'c3') {
        this.#cues.push({ id: `${type}-warning`, kind: 'warning', time: contact.time - WARNING_MS });
      }
    }
  }

  /** Kinds of the cues to play at `nowMs`; the ones returned (or stale) will not be returned again. */
  poll(nowMs: number): CueKind[] {
    const due: CueKind[] = [];
    for (const cue of this.#cues) {
      if (cue.time > nowMs || this.#fired.has(cue.id)) continue;
      this.#fired.add(cue.id);
      if (nowMs - cue.time <= STALE_MS) due.push(cue.kind);
    }
    return due;
  }
}
