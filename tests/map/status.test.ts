import { describe, expect, it } from 'vitest';

import type { Location } from '../../src/app/types';
import { placeStatus } from '../../src/map/status';

const place = (latitude: number, longitude: number, timezone: string): Location => ({
  name: 'x',
  latitude,
  longitude,
  timezone,
  source: 'city',
});
const milan = place(45.4642, 9.19, 'Europe/Rome');
const tromso = place(69.65, 18.96, 'Europe/Oslo');
const options = { elevationCorrection: true };

describe('placeStatus', () => {
  it('gives the next sunset by day and the next sunrise by night', () => {
    const day = placeStatus(milan, Date.parse('2026-12-24T11:00:00Z'), options);
    expect(day.phase).toBe('day');
    expect(day.next.kind).toBe('sunset');
    const night = placeStatus(milan, Date.parse('2026-12-24T20:00:00Z'), options);
    expect(night.phase).toBe('night');
    expect(night.next.kind).toBe('sunrise');
  });

  it('tells polar night and midnight sun apart', () => {
    expect(placeStatus(tromso, Date.parse('2026-12-24T11:00:00Z'), options).next.kind).toBe('polarNight');
    expect(placeStatus(tromso, Date.parse('2027-06-21T11:00:00Z'), options).next.kind).toBe('midnightSun');
  });
});
