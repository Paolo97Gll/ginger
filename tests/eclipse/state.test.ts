import { describe, expect, it } from 'vitest';

import { eclipseStateAt, localCircumstances } from '../../src/eclipse';
import { ECLIPSE_2026, ECLIPSE_2027 } from './records';

describe('eclipseStateAt', () => {
  const total = localCircumstances(ECLIPSE_2027, { latitude: 25.52, longitude: 33.19 }, { deltaT: 71.7 });
  const partial = localCircumstances(ECLIPSE_2026, { latitude: 41.39, longitude: 2.17 }, { deltaT: 74 });

  it('walks through the phases of a total eclipse', () => {
    const { c1, c2, max, c3, c4 } = total;
    expect(eclipseStateAt(total, c1.time - 60_000).phase).toBe('before');
    expect(eclipseStateAt(total, c1.time + 60_000).phase).toBe('partial');
    expect(eclipseStateAt(total, (c2.time + max.time) / 2).phase).toBe('central');
    expect(eclipseStateAt(total, (c3.time + c4.time) / 2).phase).toBe('partial');
    expect(eclipseStateAt(total, c4.time + 60_000).phase).toBe('after');
  });

  it('computes magnitude and obscuration from the elements at that instant', () => {
    const atMax = eclipseStateAt(total, total.max.time);
    expect(atMax.magnitude).toBeCloseTo(total.magnitude, 6);
    expect(atMax.obscuration).toBe(1);
    const early = eclipseStateAt(total, total.c1.time + 10 * 60_000);
    expect(early.magnitude).toBeGreaterThan(0);
    expect(early.magnitude).toBeLessThan(0.5);
    expect(early.obscuration).toBeLessThan(early.magnitude);
    const p = eclipseStateAt(partial, partial.max.time);
    expect(p.magnitude).toBeCloseTo(partial.magnitude, 6);
    expect(p.obscuration).toBeCloseTo(partial.obscuration, 6);
    // Magnitude is zero outside the eclipse.
    expect(eclipseStateAt(partial, partial.c1.time - 1000).magnitude).toBe(0);
    expect(eclipseStateAt(partial, partial.c4.time + 1000).obscuration).toBe(0);
  });

  it('reports progress, the next contact and the time since the last one', () => {
    const start = eclipseStateAt(partial, partial.c1.time);
    expect(start.progress).toBe(0);
    expect(start.phase).toBe('partial');
    const mid = eclipseStateAt(partial, partial.max.time + 1000);
    expect(mid.progress).toBeGreaterThan(0.3);
    expect(mid.progress).toBeLessThan(0.7);
    expect(mid.next).toEqual({ type: 'c4', time: partial.c4.time });
    expect(mid.last).toEqual({ type: 'max', time: partial.max.time, elapsed: 1000 });
    const before = eclipseStateAt(partial, partial.c1.time - 5000);
    expect(before.next).toEqual({ type: 'c1', time: partial.c1.time });
    expect(before.last).toBeNull();
    expect(before.progress).toBe(0);
    const after = eclipseStateAt(partial, partial.c4.time + 5000);
    expect(after.next).toBeNull();
    expect(after.last.type).toBe('c4');
    expect(after.progress).toBe(1);
    const central = eclipseStateAt(total, total.c2.time + 1000);
    expect(central.next.type).toBe('max');
    expect(central.last.type).toBe('c2');
  });

  it('reports no eclipse where there is none', () => {
    const none = localCircumstances(ECLIPSE_2026, { latitude: -60, longitude: 0 });
    expect(none.kind).toBe('none');
    const state = eclipseStateAt(none, Date.UTC(2026, 7, 12, 18));
    expect(state).toMatchObject({ phase: 'none', magnitude: 0, obscuration: 0, next: null, last: null });
    expect(Number.isFinite(state.sunElevation)).toBe(true);
  });

  it('is cheap enough for a one second tick', () => {
    const start = performance.now();
    for (let i = 0; i < 2000; i++) eclipseStateAt(partial, partial.c1.time + i * 1000);
    expect((performance.now() - start) / 2000).toBeLessThan(0.5);
  });
});
