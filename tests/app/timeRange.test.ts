import { describe, expect, it } from 'vitest';

import { formatTimeRange } from '../../src/app/timeRange';

const at = (iso: string) => Date.parse(iso);

describe('formatTimeRange', () => {
  it('shows only the times within one local day', () => {
    expect(formatTimeRange(at('2026-01-03T14:36:00Z'), at('2026-01-03T18:36:00Z'), 'Europe/Rome', 'en')).toBe(
      '15:36 \u2013 19:36',
    );
  });

  it('adds the date of each end, without the year, across local midnight', () => {
    expect(formatTimeRange(at('2026-01-02T22:36:00Z'), at('2026-01-03T02:36:00Z'), 'UTC', 'en')).toBe(
      '2 Jan 22:36 \u2013 3 Jan 02:36',
    );
    expect(formatTimeRange(at('2026-01-02T22:36:00Z'), at('2026-01-03T02:36:00Z'), 'UTC', 'it')).toBe(
      '2 gen 22:36 \u2013 3 gen 02:36',
    );
  });

  it('follows the time zone for the day change', () => {
    // 23:30 UTC is already the next day in Rome.
    expect(formatTimeRange(at('2026-01-02T21:00:00Z'), at('2026-01-02T23:30:00Z'), 'Europe/Rome', 'en')).toBe(
      '2 Jan 22:00 \u2013 3 Jan 00:30',
    );
  });
});
