import type {
  DataDrivenPropertyValueSpecification,
  ExpressionFilterSpecification,
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl';

import type { Settings } from '../app/types';
import type { Language } from '../i18n';
import type { EclipseGeoJson } from './eclipseGeoJson';
import { NIGHT_THRESHOLDS, northCap, northCapNight } from './night';

/** Free vector tiles (OpenStreetMap data in the OpenMapTiles schema) and fonts, without key. */
const OPENFREEMAP = 'https://tiles.openfreemap.org';
/** Free elevation tiles (Terrarium encoding), without key, for the relief. Online only. */
const MAPTERHORN = 'https://tiles.mapterhorn.com/tilejson.json';
/** Description of the online tiles. */
export const TILES_URL = `${OPENFREEMAP}/planet`;

/** Source of the online tiles. */
export const TILES_SOURCE = 'openmaptiles';
/** Source of the online elevation tiles. */
export const RELIEF_SOURCE = 'relief';
/** Source of the night polygons (data set by the map view). */
export const NIGHT_SOURCE = 'night';
/** Source of the night polygons over the north cap (data set by the map view). */
export const NIGHT_CAP_SOURCE = 'north-cap-night';

/**
 * Colours the two themes need beside the map tokens: lines and labels that must stay readable on land, on water and
 * under the night.
 */
const EXTRA = {
  light: {
    urban: '#d8dae3',
    water: '#9dbbed',
    coast: '#5f7cc0',
    primary: '#dda247',
    motorway: '#c27c24',
    street: '#ffffff',
    country: '#585c7e',
    region: '#7d829d',
    graticule: '#777d99',
    label: '#14162a',
    labelMuted: '#474b63',
    halo: '#ffffff',
    nightOpacity: [0.14, 0.06, 0.06, 0.06],
    streetOpacity: 0.9,
    wood: '#bdd3b4',
    ice: '#fbfdff',
    park: '#b5d3a8',
    reliefShadow: '#49506e',
    reliefHighlight: '#ffffff',
    reliefAccent: '#6b7090',
    reliefStrength: 0.25,
  },
  dark: {
    urban: '#3e4866',
    water: '#1a2c52',
    coast: '#607ab6',
    primary: '#ba9453',
    motorway: '#c6984b',
    street: '#7a83a2',
    country: '#9aa2c2',
    region: '#70799d',
    graticule: '#a3aed0',
    label: '#f6f8fd',
    labelMuted: '#c2c8db',
    halo: '#12182b',
    nightOpacity: [0.118, 0.134, 0.155, 0.184],
    streetOpacity: 0.65,
    wood: '#2c4a47',
    ice: '#66738f',
    park: '#2f5045',
    reliefShadow: '#05070f',
    reliefHighlight: '#8591b5',
    reliefAccent: '#141a2c',
    reliefStrength: 0.35,
  },
};

/** Lines of the graticule, every 15 degrees. */
function graticule() {
  const lines: [number, number][][] = [];
  for (let lon = -180; lon < 180; lon += 15) {
    lines.push(Array.from({ length: 35 }, (_, i): [number, number] => [lon, -85 + i * 5]));
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    lines.push(Array.from({ length: 73 }, (_, i): [number, number] => [-180 + i * 5, lat]));
  }
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'MultiLineString' as const, coordinates: lines },
  };
}

/** The colours of a theme: the map tokens and the extra ones. */
export function palette(dark: boolean) {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    ...(dark ? EXTRA.dark : EXTRA.light),
    land: token('--land', dark ? '#343e5a' : '#e4e6ec'),
    ocean: token('--ocean', dark ? '#1e2b4c' : '#f3f6fb'),
    shade: token('--shade', dark ? '#060914' : '#343a55'),
    accent: token('--acc', dark ? '#f2b544' : '#c2410c'),
  };
}

export type Palette = ReturnType<typeof palette>;

export const byZoom = (...stops: number[]) =>
  ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as DataDrivenPropertyValueSpecification<number>;

/** A filter that depends on the zoom: `first`, then each following filter from its zoom on. */
export const fromZoom = (first: ExpressionFilterSpecification, ...stops: (number | ExpressionFilterSpecification)[]) =>
  ['step', ['zoom'], first, ...stops] as unknown as ExpressionFilterSpecification;

export const textPaint = (colors: Palette) => ({
  'text-color': colors.label,
  'text-halo-color': colors.halo,
  'text-halo-width': 1.8,
});

/** Water is as pale as the empty map from far away and takes its own colour when zooming in. */
export const waterColor = (colors: Palette): DataDrivenPropertyValueSpecification<string> => [
  'interpolate',
  ['linear'],
  ['zoom'],
  4,
  colors.ocean,
  7,
  colors.water,
];

// Roads get fainter from zoom 10, mostly by 12 and fully by 14 (and their widths grow less), not to dominate the map at street level.
export const roadPaint = (color: string, opacity: number, width: number[]) => ({
  'line-color': color,
  'line-opacity': byZoom(10, 1, 12, opacity + 0.05, 14, opacity),
  'line-width': byZoom(...width),
});

/** Zoom stops of the road widths, by kind of road. */
export const ROAD_WIDTHS = {
  street: [13, 0.4, 14, 1.25, 18, 5],
  middle: [11, 0.4, 12, 1.4, 13, 2.1, 14, 3.2, 18, 7.2],
  primary: [8, 0.5, 11, 0.9, 12, 1.9, 13, 2.8, 14, 4.1, 18, 8.6],
  motorway: [6, 0.4, 10, 1.1, 12, 3.3, 13, 4.2, 14, 5.4, 18, 10],
};

export const regionBorderPaint = (colors: Palette) => ({
  'line-color': colors.region,
  'line-width': byZoom(4, 0.4, 10, 0.8),
  'line-dasharray': [4, 2],
});

export const countryBorderPaint = (colors: Palette) => ({
  'line-color': colors.country,
  'line-width': byZoom(0, 0.5, 4, 0.8, 10, 1.4),
});

export const coastPaint = (colors: Palette) => ({ 'line-color': colors.coast, 'line-width': byZoom(0, 0.4, 10, 0.7) });

export const riverPaint = (colors: Palette) => ({
  'line-color': colors.coast,
  'line-width': byZoom(7, 0.7, 10, 1.1, 16, 3),
});

/** Sources drawn by the app itself, the same with and without network. */
export function overlaySources(night: ReturnType<typeof import('./night').nightGeoJson>, eclipse?: EclipseGeoJson) {
  return {
    ...(eclipse && { eclipse: { type: 'geojson' as const, data: eclipse } }),
    graticule: { type: 'geojson' as const, data: graticule() },
    [NIGHT_SOURCE]: { type: 'geojson' as const, data: night },
    [NIGHT_CAP_SOURCE]: { type: 'geojson' as const, data: northCapNight(night) },
    'north-cap': { type: 'geojson' as const, data: northCap() },
  };
}

// The polygons are stacked, one opacity each, in the order of the thresholds: in the light theme the sunset one weighs
// more, so that the terminator reads as an edge; in the dark one the four steps darken by the same amount.
function veil(colors: Palette) {
  const [sunset, civil, nautical, astronomical] = colors.nightOpacity;
  return {
    'fill-color': colors.shade,
    'fill-opacity': [
      'case',
      ['==', ['get', 'threshold'], NIGHT_THRESHOLDS[0]],
      sunset,
      ['==', ['get', 'threshold'], NIGHT_THRESHOLDS[1]],
      civil,
      ['==', ['get', 'threshold'], NIGHT_THRESHOLDS[2]],
      nautical,
      astronomical,
    ] as ExpressionSpecification,
    'fill-antialias': false,
  };
}

/** The graticule and the night, which shades the areas only: coasts, roads, borders and labels stay above it. */
export function nightLayers(colors: Palette): LayerSpecification[] {
  return [
    {
      id: 'graticule',
      type: 'line',
      source: 'graticule',
      maxzoom: 5,
      paint: { 'line-color': colors.graticule, 'line-opacity': 0.18, 'line-width': 0.8 },
    },
    { id: 'night', type: 'fill', source: NIGHT_SOURCE, paint: veil(colors) },
  ];
}

/**
 * The tiles end at 85 degrees: on the globe the coast line also draws that edge, a ring around the north pole. Only sea
 * lies there, so a cap of water (with its own night) covers it.
 */
export function capLayers(colors: Palette): LayerSpecification[] {
  return [
    {
      id: 'north-cap',
      type: 'fill',
      source: 'north-cap',
      paint: { 'fill-color': waterColor(colors), 'fill-antialias': false },
    },
    { id: 'north-cap-night', type: 'fill', source: NIGHT_CAP_SOURCE, paint: veil(colors) },
  ];
}

/**
 * The path of an eclipse, above the night and the borders and below the place names. `font` is the label font of the
 * style they belong to.
 */
export function eclipseLayers(colors: Palette, font: string[]): LayerSpecification[] {
  const only = (kind: string): ExpressionFilterSpecification => ['==', ['get', 'kind'], kind];
  const line = (id: string, kind: string, color: string, width: number, opacity = 1): LayerSpecification => ({
    id,
    type: 'line',
    source: 'eclipse',
    filter: only(kind),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity },
  });
  return [
    // The zones are nested, so that the same light fill deepens towards the centre.
    {
      id: 'eclipse-zone',
      type: 'fill',
      source: 'eclipse',
      filter: only('zone'),
      paint: { 'fill-color': colors.accent, 'fill-opacity': 0.07, 'fill-antialias': false },
    },
    line('eclipse-contour', 'contour', colors.accent, 0.8, 0.6),
    {
      id: 'eclipse-contour-label',
      type: 'symbol',
      source: 'eclipse',
      filter: only('contour'),
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 300,
        // Facing the viewer: lying on the globe they are squashed near its edge.
        'text-pitch-alignment': 'viewport',
        'text-field': ['concat', ['to-string', ['get', 'level']], '%'],
        'text-font': font,
        'text-size': 12,
      },
      paint: textPaint(colors),
    },
    {
      id: 'eclipse-band',
      type: 'fill',
      source: 'eclipse',
      filter: only('band'),
      paint: { 'fill-color': colors.accent, 'fill-opacity': 0.38 },
    },
    line('eclipse-limit', 'limit', colors.accent, 1, 0.8),
    line('eclipse-central-halo', 'central', colors.halo, 4, 0.7),
    line('eclipse-central', 'central', colors.accent, 2),
    {
      id: 'eclipse-greatest',
      type: 'circle',
      source: 'eclipse',
      filter: only('greatest'),
      paint: {
        'circle-color': colors.accent,
        'circle-radius': 7,
        'circle-stroke-color': colors.halo,
        'circle-stroke-width': 3,
      },
    },
  ];
}

/**
 * The whole map style. It is an object built here, not a downloaded one, so that without network the map, the
 * graticule and the night are still drawn. OpenMapTiles has no land polygons: the background is the land once tiles
 * arrive (`hasTiles`), the ocean before that.
 */
export function mapStyle(options: {
  dark: boolean;
  language: Language;
  hasTiles: boolean;
  night: ReturnType<typeof import('./night').nightGeoJson>;
  eclipse?: EclipseGeoJson;
  projection: Settings['mapProjection'];
}): StyleSpecification {
  const { dark, language, hasTiles } = options;
  const extra = palette(dark);
  const { land, ocean } = extra;

  const label: DataDrivenPropertyValueSpecification<string> = [
    'coalesce',
    ['get', `name:${language}`],
    ['get', 'name:latin'],
    ['get', 'name'],
  ];
  const ofClass = (classes: string[]): ExpressionFilterSpecification => [
    'match',
    ['get', 'class'],
    classes,
    true,
    false,
  ];
  const road = (id: string, classes: string[], minzoom: number, color: string, opacity: number, width: number[]) => ({
    id,
    type: 'line' as const,
    source: TILES_SOURCE,
    'source-layer': 'transportation',
    minzoom,
    filter: ofClass(classes),
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: roadPaint(color, opacity, width),
  });
  const border = (id: string, levels: number[], minzoom: number) => ({
    id,
    type: 'line' as const,
    source: TILES_SOURCE,
    'source-layer': 'boundary',
    minzoom,
    filter: [
      'all',
      ['match', ['get', 'admin_level'], levels, true, false],
      ['!=', ['get', 'maritime'], 1],
    ] as ExpressionFilterSpecification,
  });
  const cover = (id: string, layer: string, color: string, opacity: number) => ({
    id,
    type: 'fill' as const,
    source: TILES_SOURCE,
    'source-layer': layer,
    paint: { 'fill-color': color, 'fill-opacity': opacity, 'fill-antialias': false },
  });
  // Few labels, more of them only when zooming in; the wide padding keeps them apart. A place never leaves once it is
  // shown: the rank limits only widen with the zoom, and the tile ranks only improve with it.
  const place = (
    id: string,
    filter: ExpressionFilterSpecification,
    zoom: { min: number; max?: number },
    look: { size: DataDrivenPropertyValueSpecification<number>; bold?: boolean; muted?: boolean },
  ) => ({
    id,
    type: 'symbol' as const,
    source: TILES_SOURCE,
    'source-layer': 'place',
    minzoom: zoom.min,
    maxzoom: zoom.max ?? 24,
    filter,
    layout: {
      'text-field': label,
      'text-font': [look.bold ? 'Noto Sans Bold' : 'Noto Sans Regular'],
      'text-size': look.size,
      'text-max-width': 8,
      'text-padding': 16,
      'symbol-sort-key': ['get', 'rank'] as DataDrivenPropertyValueSpecification<number>,
    },
    paint: look.muted ? { ...textPaint(extra), 'text-color': extra.labelMuted } : textPaint(extra),
  });
  const rankUpTo = (kind: string, rank: number): ExpressionFilterSpecification => [
    'all',
    ['==', ['get', 'class'], kind],
    ['<=', ['get', 'rank'], rank],
  ];
  // Provincial capitals go with the best ranked towns, whatever their own rank.
  const town = (rank: number): ExpressionFilterSpecification => [
    'all',
    ['==', ['get', 'class'], 'town'],
    ['any', ['has', 'capital'], ['<=', ['get', 'rank'], rank]],
  ];
  return {
    version: 8,
    projection: { type: options.projection },
    glyphs: `${OPENFREEMAP}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      [TILES_SOURCE]: { type: 'vector', url: TILES_URL },
      // The tile description does not state the zoom range.
      [RELIEF_SOURCE]: { type: 'raster-dem', url: MAPTERHORN, tileSize: 512, maxzoom: 12 },
      ...overlaySources(options.night, options.eclipse),
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': hasTiles ? land : ocean } },
      { ...cover('wood', 'landcover', extra.wood, 0.7), filter: ofClass(['wood']) },
      { ...cover('ice', 'landcover', extra.ice, 0.9), filter: ofClass(['ice']) },
      cover('park', 'park', extra.park, 0.25),
      {
        id: 'urban',
        type: 'fill',
        source: TILES_SOURCE,
        'source-layer': 'landuse',
        minzoom: 9,
        filter: ofClass(['residential', 'commercial', 'industrial', 'retail']),
        paint: { 'fill-color': extra.urban, 'fill-opacity': 0.6 },
      },
      {
        id: 'hillshade',
        type: 'hillshade',
        source: RELIEF_SOURCE,
        paint: {
          'hillshade-exaggeration': extra.reliefStrength,
          'hillshade-shadow-color': extra.reliefShadow,
          'hillshade-highlight-color': extra.reliefHighlight,
          'hillshade-accent-color': extra.reliefAccent,
        },
      },
      // Below the water areas, which hide the centre lines crossing lakes.
      {
        id: 'waterway',
        type: 'line',
        source: TILES_SOURCE,
        'source-layer': 'waterway',
        minzoom: 7,
        filter: ofClass(['river', 'canal']),
        paint: riverPaint(extra),
      },
      {
        id: 'water',
        type: 'fill',
        source: TILES_SOURCE,
        'source-layer': 'water',
        paint: { 'fill-color': waterColor(extra) },
      },
      {
        id: 'building',
        type: 'fill',
        source: TILES_SOURCE,
        'source-layer': 'building',
        minzoom: 14,
        paint: { 'fill-color': extra.urban },
      },
      ...nightLayers(extra),
      {
        id: 'coast',
        type: 'line',
        source: TILES_SOURCE,
        'source-layer': 'water',
        paint: coastPaint(extra),
      },
      ...capLayers(extra),
      road('road-street', ['minor', 'service'], 13, extra.street, extra.streetOpacity, ROAD_WIDTHS.street),
      road('road-middle', ['secondary', 'tertiary'], 11, extra.street, extra.streetOpacity, ROAD_WIDTHS.middle),
      road('road-primary', ['primary'], 8, extra.primary, 0.85, ROAD_WIDTHS.primary),
      road('road-motorway', ['motorway', 'trunk'], 6, extra.motorway, 0.85, ROAD_WIDTHS.motorway),
      {
        ...border('border-region', [3, 4], 4),
        paint: regionBorderPaint(extra),
      },
      {
        ...border('border-country', [2], 0),
        paint: countryBorderPaint(extra),
      },
      ...(options.eclipse ? eclipseLayers(extra, ['Noto Sans Regular']) : []),
      {
        id: 'road-name',
        type: 'symbol',
        source: TILES_SOURCE,
        'source-layer': 'transportation_name',
        minzoom: 14,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 400,
          'text-field': label,
          'text-font': ['Noto Sans Regular'],
          'text-size': 12,
          'text-padding': 16,
        },
        paint: textPaint(extra),
      },
      // Later layers win the collisions: the most important places come last.
      place(
        'place-hamlet',
        ofClass(['hamlet', 'suburb', 'quarter', 'neighbourhood']),
        { min: 14 },
        { size: 11, muted: true },
      ),
      place(
        'place-village',
        fromZoom(rankUpTo('village', 12), 13, ofClass(['village'])),
        { min: 12 },
        { size: 12, muted: true },
      ),
      place('place-town', fromZoom(town(10), 9, town(12), 11, ofClass(['town'])), { min: 7 }, { size: 12 }),
      place(
        'place-city',
        fromZoom(rankUpTo('city', 6), 6, ofClass(['city'])),
        { min: 4 },
        { size: ['step', ['zoom'], 13, 8, 14], bold: true },
      ),
      place('place-country-major', rankUpTo('country', 2), { min: 2, max: 3 }, { size: 12, bold: true }),
      place('place-country', ofClass(['country']), { min: 3, max: 7 }, { size: 13, bold: true }),
    ],
  };
}
