import { getEclipseRecords } from '../../src/data/eclipses';
import { EclipseCatalog, eclipseStateAt, localCircumstances, mayBeVisible } from '../../src/eclipse';

/** Micro benchmark, not collected by Vitest. Run with `npx tsx tests/eclipse/bench.ts` where tsx is available. */
function time(label: string, runs: number, task: (i: number) => void): void {
  task(0);
  const start = performance.now();
  for (let i = 0; i < runs; i++) task(i);
  console.log(`${label}: ${((performance.now() - start) / runs).toFixed(4)} ms`);
}

const records = getEclipseRecords();
const place = { latitude: 45.8206, longitude: 8.8251, elevation: 382 };
const total = records.find((r) => r.year === 2026 && r.month === 8);
const circumstances = localCircumstances(total, { latitude: 41.39, longitude: 2.17 });

time('localCircumstances (visible partial)', 5000, () =>
  localCircumstances(total, { latitude: 41.39, longitude: 2.17 }),
);
time('whole catalog pre-screen', 200, () => records.forEach((r) => mayBeVisible(r, place)));
time('whole catalog isVisible (fresh catalog)', 20, () => {
  const catalog = new EclipseCatalog();
  catalog.list().forEach((e) => catalog.isVisible(e.index, place));
});
time('eclipseStateAt', 20000, (i) => eclipseStateAt(circumstances, circumstances.c1.time + i * 1000));
