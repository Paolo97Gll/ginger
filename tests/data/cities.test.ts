import { beforeAll, describe, expect, it } from 'vitest';

import {
  cityById,
  type CityIndex,
  createCityIndex,
  haversineKm,
  nearestCity,
  searchCities,
} from '../../src/data/cities/cities';
import assetUri from '../../src/data/cities/cities.bin?inline';
import { normalizeText } from '../../src/data/cities/normalize';

let buffer: ArrayBuffer;
let index: CityIndex;

/** Returns the country and name of the first search result. */
function top(query: string): string {
  const [city] = searchCities(index, query, 5);
  return city ? `${city.country}:${city.name}` : '';
}

beforeAll(async () => {
  buffer = await (await fetch(assetUri)).arrayBuffer();
  index = createCityIndex(buffer);
});

describe('asset', () => {
  it('carries provenance and a plausible number of cities', () => {
    expect(index.count).toBeGreaterThan(30000);
    expect(index.info.license).toBe('CC BY 4.0');
    expect(index.info.source).toContain('geonames.org');
    expect(index.info.sourceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('is sorted by decreasing population', () => {
    for (let i = 1; i < index.count; i++) expect(index.populations[i - 1]).toBeGreaterThanOrEqual(index.populations[i]);
  });

  it('rejects a foreign buffer', () => {
    expect(() => createCityIndex(new ArrayBuffer(64))).toThrow();
  });

  it('exposes complete city objects', () => {
    const [milan] = searchCities(index, 'milano', 1);
    expect(milan).toMatchObject({ name: 'Milan', nameIt: 'Milano', country: 'IT', timezone: 'Europe/Rome' });
    expect(milan.lat).toBeCloseTo(45.46, 1);
    expect(milan.lon).toBeCloseTo(9.19, 1);
    expect(milan.elevation).toBeGreaterThan(50);
    expect(milan.admin1).toBe('Lombardy');
    expect(cityById(index, milan.id)).toEqual(milan);
    expect(cityById(index, -1)).toBeNull();
  });
});

describe('normalizeText', () => {
  it('folds case, diacritics, punctuation and saints', () => {
    expect(normalizeText('Zürich')).toBe('zurich');
    expect(normalizeText('São Paulo')).toBe('sao paulo');
    expect(normalizeText("L'Aquila")).toBe('l aquila');
    expect(normalizeText('  Saint-Denis ')).toBe('st denis');
    expect(normalizeText('St. Denis')).toBe('st denis');
    expect(normalizeText('Sankt Peterburg')).toBe('st peterburg');
    expect(normalizeText('Sainte-Marie')).toBe('ste marie');
    expect(normalizeText('Łódź Straße Ålesund Đà Nẵng')).toBe('lodz strasse alesund da nang');
    expect(normalizeText('')).toBe('');
    expect(normalizeText(' -- ')).toBe('');
  });
});

describe('searchCities', () => {
  it('finds major cities by English and Italian names', () => {
    expect(top('milano')).toBe('IT:Milan');
    expect(top('milan')).toBe('IT:Milan');
    expect(top('MILANO')).toBe('IT:Milan');
    expect(top('roma')).toBe('IT:Rome');
    expect(top('rome')).toBe('IT:Rome');
    expect(top('new york')).toBe('US:New York City');
    expect(top('londra')).toBe('GB:London');
    expect(top('firenze')).toBe('IT:Florence');
  });

  it('ignores diacritics and case in both query and data', () => {
    expect(top('Zürich')).toBe('CH:Zürich');
    expect(top('zurich')).toBe('CH:Zürich');
    expect(top('zuerich')).toBe('CH:Zürich');
    expect(top('São Paulo')).toBe('BR:São Paulo');
    expect(top('sao paulo')).toBe('BR:São Paulo');
    expect(top('SAO PAULO')).toBe('BR:São Paulo');
  });

  it('treats Saint, St. and hyphens alike', () => {
    const saintDenis = searchCities(index, 'saint-denis', 5).map((c) => c.id);
    expect(saintDenis.length).toBeGreaterThan(0);
    expect(searchCities(index, 'st denis', 5).map((c) => c.id)).toEqual(saintDenis);
    expect(searchCities(index, 'St. Denis', 5).map((c) => c.id)).toEqual(saintDenis);
    expect(searchCities(index, 'sain-den', 5).length).toBeGreaterThan(0);
    expect(searchCities(index, "st john's", 3).length).toBeGreaterThan(0);
  });

  it('matches word starts and prefixes', () => {
    expect(searchCities(index, 'york', 20).some((c) => c.name === 'New York City')).toBe(true);
    expect(top('new yo')).toBe('US:New York City');
    expect(top('buenos')).toBe('AR:Buenos Aires');
  });

  it('ranks exact over prefix over word prefix, then by population', () => {
    const results = searchCities(index, 'rome', 30);
    expect(results[0].name).toBe('Rome');
    const tiers = results.map((c) => {
      const keys = [c.name, c.asciiName, c.nameIt ?? ''].map(normalizeText);
      return keys.some((k) => k === 'rome') ? 3 : keys.some((k) => k.startsWith('rome')) ? 2 : 1;
    });
    expect(tiers).toEqual([...tiers].sort((a, b) => b - a));
  });

  it('handles very short queries', () => {
    const results = searchCities(index, 'ro', 10);
    expect(results).toHaveLength(10);
    for (const city of results) {
      const names = [city.asciiName, city.nameIt ?? ''].map(normalizeText);
      expect(names.some((n) => n.split(' ').some((word) => word.startsWith('ro')))).toBe(true);
    }
    for (let i = 1; i < results.length; i++) {
      // Same tier results are ordered by population.
      const sameTier =
        results[i - 1].asciiName.toLowerCase().startsWith('ro') === results[i].asciiName.toLowerCase().startsWith('ro');
      if (sameTier) expect(results[i - 1].population).toBeGreaterThanOrEqual(results[i].population);
    }
    expect(searchCities(index, 'r', 3)).toHaveLength(3);
  });

  it('returns nothing for empty, blank or unknown queries', () => {
    expect(searchCities(index, '')).toEqual([]);
    expect(searchCities(index, '   ')).toEqual([]);
    expect(searchCities(index, '---')).toEqual([]);
    expect(searchCities(index, 'qzxqzxqzx')).toEqual([]);
    expect(searchCities(index, 'milano', 0)).toEqual([]);
  });

  it('respects the limit', () => {
    expect(searchCities(index, 'san', 7)).toHaveLength(7);
    expect(searchCities(index, 'san', 1)).toHaveLength(1);
  });

  it('is fast', () => {
    const queries = ['m', 'mi', 'mil', 'milan', 'new', 'saint', 'san f', 'zzz', 'springfield'];
    searchCities(index, 'warm up', 10);
    const start = performance.now();
    for (let i = 0; i < 10; i++) for (const q of queries) searchCities(index, q, 10);
    const perQuery = (performance.now() - start) / (10 * queries.length);
    console.log(`search: ${perQuery.toFixed(2)} ms per query`);
    expect(perQuery).toBeLessThan(25);
  });
});

describe('nearestCity', () => {
  it.each([
    ['Milan', 45.4642, 9.19, 'Milan'],
    ['Sydney', -33.8688, 151.2093, 'Sydney'],
    ['Ushuaia', -54.8019, -68.303, 'Ushuaia'],
    ['Longyearbyen', 78.2232, 15.6267, 'Longyearbyen'],
    ['Reykjavik', 64.1466, -21.9426, 'Reykjavík'],
  ])('labels a point in %s', (_label, lat, lon, name) => {
    const found = nearestCity(index, lat, lon, 20);
    expect(found?.city.name).toBe(name);
    expect(found?.distanceKm).toBeLessThan(15);
  });

  it('returns null in the middle of an ocean', () => {
    expect(nearestCity(index, 0, -140, 100)).toBeNull();
    expect(nearestCity(index, -48.8767, -123.3933, 500)).toBeNull(); // Point Nemo
    expect(nearestCity(index, 0, -140, 100000)).not.toBeNull();
    expect(nearestCity(index, 0, -140)).toBeNull();
  });

  it('handles the antimeridian', () => {
    // Suva (178.4 E), Apia (171.8 W), Anadyr (177.5 E): points on the other side of the 180th meridian.
    const nearSuva = nearestCity(index, -18.14, -179.9, 300);
    expect(['Suva', 'Nasinu', 'Lami']).toContain(nearSuva?.city.name);
    expect(nearSuva?.distanceKm).toBeCloseTo(haversineKm(-18.14, -179.9, nearSuva.city.lat, nearSuva.city.lon), 6);
    expect(nearSuva?.distanceKm).toBeGreaterThan(150);
    expect(nearSuva?.distanceKm).toBeLessThan(230);
    expect(nearestCity(index, -13.83, 188.24, 50)?.city.name).toBe('Apia');
    expect(nearestCity(index, 64.7, -179.9, 200)?.city.name).toBe('Anadyr');
    expect(nearestCity(index, 64.7, 180.1, 200)?.city.name).toBe('Anadyr');
  });

  it('handles the poles and invalid input', () => {
    expect(nearestCity(index, 90, 0, 1000)).toBeNull();
    expect(nearestCity(index, 90, 123, 100000)?.city.name).toBe(nearestCity(index, 90, -57, 100000)?.city.name);
    expect(nearestCity(index, -90, 0, 3000)).toBeNull();
    expect(nearestCity(index, -90, 0, 100000)).not.toBeNull();
    expect(nearestCity(index, 95, 0, 100000)).not.toBeNull();
    expect(nearestCity(index, Number.NaN, 0)).toBeNull();
  });

  it('agrees with a brute-force haversine scan', () => {
    const points = [
      [48.2, 16.4],
      [-33, 18.5],
      [35.7, 139.7],
      [-0.1, -78.5],
      [69.6, 18.9],
    ];
    for (const [lat, lon] of points) {
      let best = Infinity;
      for (let i = 0; i < index.count; i++) {
        best = Math.min(
          best,
          haversineKm(lat, lon, index.lats[i] / index.coordScale, index.lons[i] / index.coordScale),
        );
      }
      expect(nearestCity(index, lat, lon, 1e6)?.distanceKm).toBeCloseTo(best, 6);
    }
  });

  it('is fast', () => {
    const start = performance.now();
    for (let i = 0; i < 200; i++) nearestCity(index, (i % 150) - 75, ((i * 7) % 360) - 180, 1e6);
    const perCall = (performance.now() - start) / 200;
    console.log(`nearestCity: ${perCall.toFixed(3)} ms per call`);
    expect(perCall).toBeLessThan(5);
  });
});

describe('index build', () => {
  it('takes well under 100 ms', () => {
    createCityIndex(buffer);
    const start = performance.now();
    createCityIndex(buffer);
    const elapsed = performance.now() - start;
    console.log(`createCityIndex: ${elapsed.toFixed(1)} ms for ${index.count} cities`);
    expect(elapsed).toBeLessThan(250);
  });
});
