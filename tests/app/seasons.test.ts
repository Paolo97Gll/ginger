import { describe, expect, it } from 'vitest';

import { ACCURATE_UNTIL_YEAR, seasonRows, seasonStatus } from '../../src/app/seasons';

const DAY = 86_400_000;

describe('seasonRows', () => {
  it('computes the March equinox of 2026 (20 March, 14:46 UTC)', () => {
    const [march] = seasonRows(2026, 45);
    expect(Math.abs(march.time - Date.UTC(2026, 2, 20, 14, 46))).toBeLessThan(5 * 60_000);
  });

  it('names the seasons by hemisphere', () => {
    expect(seasonRows(2026, 45).map((row) => row.season)).toEqual(['spring', 'summer', 'autumn', 'winter']);
    expect(seasonRows(2026, -33).map((row) => row.season)).toEqual(['autumn', 'winter', 'spring', 'summer']);
    expect(seasonRows(2026, 0)[0].season).toBe('spring');
  });

  it('is in calendar order and the winter lasts until the March of the next year', () => {
    const rows = seasonRows(2026, 45);
    expect(rows.map((row) => row.time)).toEqual([...rows.map((row) => row.time)].sort((a, b) => a - b));
    const winter = rows[3];
    const nextMarch = seasonRows(2027, 45)[0].time;
    expect(winter.durationMs).toBe(nextMarch - winter.time);
    expect(winter.durationMs / DAY).toBeGreaterThan(88);
    expect(winter.durationMs / DAY).toBeLessThan(91);
  });

  it('flags events after 2100 as approximate', () => {
    expect(seasonRows(ACCURATE_UNTIL_YEAR, 45).every((row) => !row.approximate)).toBe(true);
    // The winter of 2100 ends in 2101: exact date, approximate length.
    expect(seasonRows(ACCURATE_UNTIL_YEAR, 45)[3]).toMatchObject({ approximate: false, durationApproximate: true });
    expect(seasonRows(2101, 45).every((row) => row.approximate)).toBe(true);
  });
});

describe('seasonStatus', () => {
  const [march] = seasonRows(2026, 45);
  it('is future with the remaining time before the event', () => {
    expect(seasonStatus(march.time, march.time - DAY)).toEqual({ past: false, remainingMs: DAY });
    expect(seasonStatus(march.time, march.time - 200 * DAY)).toEqual({ past: false, remainingMs: 200 * DAY });
  });
  it('is past exactly on the event and after it', () => {
    expect(seasonStatus(march.time, march.time)).toEqual({ past: true, remainingMs: 0 });
    expect(seasonStatus(march.time, march.time + DAY)).toEqual({ past: true, remainingMs: 0 });
  });
});
