import { describe, expect, it, vi } from 'vitest';

import { searchOnline } from '../../src/app/geocoding';

const reply = (body: unknown, ok = true, status = 200) =>
  vi.fn(async () => ({ ok, status, json: async () => body }) as Response) as unknown as typeof fetch;

describe('searchOnline', () => {
  it('maps valid results and builds the request', async () => {
    const fetcher = reply({
      results: [
        {
          name: 'Malnate',
          latitude: 45.8,
          longitude: 8.89,
          elevation: 332,
          timezone: 'Europe/Rome',
          country: 'Italy',
          admin1: 'Lombardy',
        },
        { name: 'Nowhere', latitude: 1, longitude: 2, timezone: 'Europe/Rome' },
      ],
    });
    const results = await searchOnline('Mal nate', 'it', fetcher);
    expect(fetcher).toHaveBeenCalledWith(
      'https://geocoding-api.open-meteo.com/v1/search?name=Mal%20nate&count=8&language=it&format=json',
      { signal: expect.any(AbortSignal) },
    );
    expect(results).toEqual([
      {
        place: {
          name: 'Malnate',
          latitude: 45.8,
          longitude: 8.89,
          elevation: 332,
          timezone: 'Europe/Rome',
          source: 'city',
        },
        detail: 'Lombardy, Italy',
      },
      {
        place: {
          name: 'Nowhere',
          latitude: 1,
          longitude: 2,
          elevation: undefined,
          timezone: 'Europe/Rome',
          source: 'city',
        },
        detail: '',
      },
    ]);
  });

  it('returns nothing when the response has no results', async () => {
    expect(await searchOnline('zzzz', 'en', reply({ generationtime_ms: 0.4 }))).toEqual([]);
    expect(await searchOnline('zzzz', 'en', reply({ results: [] }))).toEqual([]);
  });

  it('drops results with an unknown time zone or unusable coordinates', async () => {
    const good = { name: 'A', latitude: 1, longitude: 2, timezone: 'Europe/Rome' };
    const results = await searchOnline(
      'a',
      'en',
      reply({
        results: [
          { ...good, timezone: 'Nowhere/Land' },
          { ...good, timezone: undefined },
          { ...good, latitude: 'x' },
          { ...good, latitude: 95 },
          { ...good, name: '' },
          null,
          good,
        ],
      }),
    );
    expect(results).toHaveLength(1);
  });

  it('rejects on HTTP errors and network errors', async () => {
    await expect(searchOnline('a', 'en', reply({ error: true }, false, 400))).rejects.toThrow();
    await expect(
      searchOnline('a', 'en', vi.fn(async () => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch),
    ).rejects.toThrow();
  });
});
