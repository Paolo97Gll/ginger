import { dailyEvents, solarYear, sunPosition } from '../../src/engine';

/**
 * Micro benchmark, not collected by Vitest. Run with `npx tsx tests/engine/bench.ts` where tsx is available.
 */
function time(label: string, runs: number, task: () => void): void {
  task();
  const start = performance.now();
  for (let i = 0; i < runs; i++) task();
  console.log(`${label}: ${((performance.now() - start) / runs).toFixed(4)} ms`);
}

const place = { latitude: 45.8206, longitude: 8.8251, elevation: 382 };
let i = 0;
time('sunPosition', 100_000, () => sunPosition(1_780_000_000_000 + i++ * 60_000, place));
time('dailyEvents (Varese)', 500, () =>
  dailyEvents(place, { year: 2026, month: 1 + (i++ % 12), day: 15 }, 'Europe/Rome'),
);
time('dailyEvents (Tromso)', 500, () =>
  dailyEvents({ latitude: 69.6492, longitude: 18.9553 }, { year: 2026, month: 1 + (i++ % 12), day: 15 }, 'Europe/Oslo'),
);
time('solarYear', 20, () => solarYear(place, 2026, 'Europe/Rome'));
