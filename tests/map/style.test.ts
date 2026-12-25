// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { nightGeoJson } from '../../src/map/night';
import { offlineMapStyle } from '../../src/map/offlineStyle';
import { mapStyle } from '../../src/map/style';

describe('mapStyle', () => {
  it('draws the covers and the relief under the rivers, and the rivers under the water', () => {
    const night = nightGeoJson(Date.parse('2026-12-24T11:00:00Z'));
    const ids = mapStyle({ dark: false, language: 'en', hasTiles: true, night, projection: 'globe' }).layers.map(
      (layer) => layer.id,
    );
    expect(ids.slice(0, 8)).toEqual(['background', 'wood', 'ice', 'park', 'urban', 'hillshade', 'waterway', 'water']);
  });
});

describe('map projection', () => {
  const night = nightGeoJson(Date.parse('2026-12-24T11:00:00Z'));
  const options = { dark: false, language: 'en' as const, night, version: 'v', rivers: 'blob:rivers' };

  it.each(['globe', 'mercator'] as const)('is set to %s in both styles', (projection) => {
    expect(mapStyle({ ...options, hasTiles: true, projection }).projection).toEqual({ type: projection });
    expect(offlineMapStyle({ ...options, projection }).projection).toEqual({ type: projection });
  });
});

describe('offlineMapStyle', () => {
  const night = nightGeoJson(Date.parse('2026-12-24T11:00:00Z'));
  const options = { language: 'it' as const, night, version: 'v', rivers: 'blob:rivers', projection: 'globe' as const };

  it('needs nothing from the network', () => {
    const style = offlineMapStyle({ dark: true, ...options });
    expect(style.glyphs).toBeUndefined();
    const urls = JSON.stringify(style.sources, (key, value: unknown) =>
      key === 'attribution' || (key === 'data' && typeof value !== 'string') ? '' : value,
    );
    expect(urls).not.toContain('https:');
  });

  it('draws the night like the online map, above the areas and below the lines', () => {
    const offline = offlineMapStyle({ dark: false, ...options }).layers;
    const online = mapStyle({ dark: false, language: 'it', hasTiles: true, night, projection: 'globe' }).layers;
    for (const id of ['graticule', 'night', 'north-cap', 'north-cap-night']) {
      expect(offline.find((layer) => layer.id === id)).toEqual(online.find((layer) => layer.id === id));
    }
    const ids = offline.map((layer) => layer.id);
    expect(ids.indexOf('water')).toBeLessThan(ids.indexOf('night'));
    expect(ids.indexOf('night')).toBeLessThan(ids.indexOf('border-country'));
  });
});
