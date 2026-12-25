import { describe, expect, it } from 'vitest';

import { dailyEvents, solarYear, sunPosition } from '../../src/engine';

/** Generous ceilings (about 20 times the measured timings) so that the suite is not flaky on slow CI machines. */
describe('performance', () => {
  const place = { latitude: 41.9028, longitude: 12.4964, elevation: 21 };

  it('computes a full year in well under a second', () => {
    const start = performance.now();
    solarYear(place, 2026, 'Europe/Rome');
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('computes the events of a day in a few milliseconds', () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++)
      dailyEvents(place, { year: 2026, month: 1 + (i % 12), day: 1 + (i % 28) }, 'Europe/Rome');
    expect((performance.now() - start) / 100).toBeLessThan(5);
  });

  it('computes a Sun position in microseconds', () => {
    const start = performance.now();
    for (let i = 0; i < 10_000; i++) sunPosition(1_780_000_000_000 + i * 60_000, place);
    expect((performance.now() - start) / 10_000).toBeLessThan(0.05);
  });
});
