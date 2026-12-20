import { describe, expect, it, vi } from 'vitest';

import { parseCoordinates, placeAt } from '../../src/app/coordinates';
import type { City } from '../../src/data/cities/cities';

describe('parseCoordinates', () => {
  it.each([
    ['45.4642, 9.19', 45.4642, 9.19],
    ['45.4642,9.19', 45.4642, 9.19],
    ['  -33.87; 151.21 ', -33.87, 151.21],
    ['45.4642 9.19', 45.4642, 9.19],
    ['45\t-9', 45, -9],
    ['+90, -180', 90, -180],
    ['.5, 5.', 0.5, 5],
  ])('accepts %j', (text, latitude, longitude) => {
    expect(parseCoordinates(text)).toEqual({ latitude, longitude });
  });

  it.each(['', '45', '45, ', 'a, b', '45,5 9,2', '1, 2, 3', '45.1.2, 9', '45° N, 9° E', '1e2, 3'])(
    'rejects the format of %j',
    (text) => {
      expect(parseCoordinates(text)).toBe('format');
    },
  );

  it.each(['90.01, 0', '-91, 0', '0, 180.5', '0, -181'])('rejects the range of %j', (text) => {
    expect(parseCoordinates(text)).toBe('range');
  });
});

const milan = { name: 'Milan', nameIt: 'Milano', elevation: 122 } as City;

describe('placeAt', () => {
  const deps = (nearest: { city: City } | null, timezone = 'Europe/Rome') => ({
    timezoneAt: vi.fn(async () => timezone),
    nearestCity: vi.fn(async () => nearest),
  });

  it('keeps the given name and borrows the elevation of the nearest city', async () => {
    const place = await placeAt({ latitude: 45.5, longitude: 9.2 }, ' My spot ', deps({ city: milan }));
    expect(place).toEqual({
      name: 'My spot',
      nameIt: undefined,
      latitude: 45.5,
      longitude: 9.2,
      elevation: 122,
      timezone: 'Europe/Rome',
      source: 'city',
    });
  });

  it('labels an unnamed point after the nearest city', async () => {
    const place = await placeAt({ latitude: 45.5, longitude: 9.2 }, '', deps({ city: milan }));
    expect(place).toMatchObject({ name: 'Milan', nameIt: 'Milano', elevation: 122, source: 'custom' });
  });

  it('has no name and no elevation when no city is near', async () => {
    const place = await placeAt({ latitude: 0, longitude: -30 }, '', deps(null, 'Etc/GMT+2'));
    expect(place).toMatchObject({ name: '', elevation: undefined, timezone: 'Etc/GMT+2', source: 'custom' });
  });

  it('tolerates a failing city lookup and rejects an unknown time zone', async () => {
    const failing = {
      timezoneAt: async () => 'Europe/Rome',
      nearestCity: async (): Promise<null> => Promise.reject(new Error('x')),
    };
    expect(await placeAt({ latitude: 1, longitude: 1 }, '', failing)).toMatchObject({ name: '' });
    await expect(placeAt({ latitude: 1, longitude: 1 }, '', deps(null, 'Nowhere/Land'))).rejects.toThrow();
  });
});
