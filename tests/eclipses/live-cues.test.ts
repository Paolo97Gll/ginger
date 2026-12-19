import { describe, expect, it } from 'vitest';

import { localCircumstances } from '../../src/eclipse';
import { CueScheduler, STALE_MS } from '../../src/eclipses/live/cues';
import { ECLIPSE_2026, ECLIPSE_2027 } from '../eclipse/records';

const total = localCircumstances(ECLIPSE_2027, { latitude: 25.52, longitude: 33.19 }, { deltaT: 71.7 });
const partial = localCircumstances(ECLIPSE_2026, { latitude: 41.39, longitude: 2.17 }, { deltaT: 74 });

describe('CueScheduler', () => {
  it('plays a beep at each contact and a warning 10 s before C2 and C3, once', () => {
    const scheduler = new CueScheduler(total);
    const heard: string[] = [];
    // Tick every second from a minute before C1 to a minute after C4.
    for (let ms = total.c1.time - 60_000; ms <= total.c4.time + 60_000; ms += 1000) {
      for (const cue of scheduler.poll(ms)) heard.push(cue);
    }
    // c1, warning, c2, max, warning, c3, c4
    expect(heard).toEqual(['contact', 'warning', 'contact', 'contact', 'warning', 'contact', 'contact']);
    expect(scheduler.poll(total.c4.time + 120_000)).toEqual([]);
  });

  it('has no warnings without a central phase', () => {
    const scheduler = new CueScheduler(partial);
    const heard: string[] = [];
    for (let ms = partial.c1.time - 1000; ms <= partial.c4.time + 1000; ms += 1000) heard.push(...scheduler.poll(ms));
    // Barcelona sees the Sun set before C4: that contact is silent.
    expect(partial.c4.sunUp).toBe(false);
    expect(heard).toEqual(['contact', 'contact']);
  });

  it('fires nothing before a cue, and never twice for the same one', () => {
    const scheduler = new CueScheduler(total);
    expect(scheduler.poll(total.c1.time - 1)).toEqual([]);
    expect(scheduler.poll(total.c1.time)).toEqual(['contact']);
    expect(scheduler.poll(total.c1.time + 1000)).toEqual([]);
  });

  it('drops stale cues, for example after resuming from the background', () => {
    const scheduler = new CueScheduler(total);
    // Back in the app in the middle of totality: C1 and the warning for C2 are long gone.
    expect(scheduler.poll(total.c2.time + 5 * STALE_MS)).toEqual([]);
    expect(scheduler.poll(total.c2.time + 5 * STALE_MS + 1000)).toEqual([]);
    // A fresh cue still fires: the maximum is 3 s old at most.
    expect(scheduler.poll(total.max.time + STALE_MS)).toEqual(['contact']);
  });

  it('skips contacts with the Sun below the horizon', () => {
    const scheduler = new CueScheduler({ ...total, c1: { ...total.c1, sunUp: false } });
    expect(scheduler.poll(total.c1.time)).toEqual([]);
  });
});
