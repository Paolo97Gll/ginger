import type {
  DataDrivenPropertyValueSpecification,
  ExpressionFilterSpecification,
  StyleSpecification,
} from 'maplibre-gl';

import type { Settings } from '../app/types';
import type { Language } from '../i18n';
import type { EclipseGeoJson } from './eclipseGeoJson';
import {
  byZoom,
  capLayers,
  coastPaint,
  countryBorderPaint,
  eclipseLayers,
  fromZoom,
  nightLayers,
  overlaySources,
  palette,
  regionBorderPaint,
  riverPaint,
  ROAD_WIDTHS,
  roadPaint,
  textPaint,
  waterColor,
} from './style';

/** Protocol under which the map view serves the tiles of the offline archive. */
export const OFFLINE_PROTOCOL = 'ginger-offline';

const SOURCE = 'protomaps';
const RIVERS = 'rivers';

/**
 * Font stacks of the labels. Without a `glyphs` URL MapLibre draws them on the device with these CSS families, taking
 * the weight from the first name: "Manrope Bold" matches no font and falls back to the app's Manrope, in bold.
 */
const REGULAR = ['Manrope'];
const BOLD = ['Manrope Bold', 'Manrope'];

/**
 * The style of the bundled world map (Protomaps basemap schema, zoom 0 to 6, overzoomed beyond), made to look like the
 * online one.
 */
export function offlineMapStyle(options: {
  dark: boolean;
  language: Language;
  night: ReturnType<typeof import('./night').nightGeoJson>;
  version: string;
  /** URL of the rivers GeoJSON. */
  rivers: string;
  eclipse?: EclipseGeoJson;
  projection: Settings['mapProjection'];
}): StyleSpecification {
  const { dark, language, version } = options;
  const colors = palette(dark);
  const kind = (...kinds: string[]): ExpressionFilterSpecification => ['match', ['get', 'kind'], kinds, true, false];
  const detail = (...kinds: string[]): ExpressionFilterSpecification => [
    'match',
    ['get', 'kind_detail'],
    kinds,
    true,
    false,
  ];
  const fill = (id: string, layer: string, color: string, opacity: number, kinds: string[]) => ({
    id,
    type: 'fill' as const,
    source: SOURCE,
    'source-layer': layer,
    filter: kind(...kinds),
    paint: { 'fill-color': color, 'fill-opacity': opacity, 'fill-antialias': false },
  });
  // The NE zoom from which each river is meant to show.
  const riversUpTo = (zoom: number): ExpressionFilterSpecification => ['<=', ['get', 'min_zoom'], zoom];
  const road = (
    id: string,
    filter: ExpressionFilterSpecification,
    minzoom: number,
    color: string,
    width: number[],
  ) => ({
    id,
    type: 'line' as const,
    source: SOURCE,
    'source-layer': 'roads',
    minzoom,
    // Ramps would be mere stubs at these zooms.
    filter: ['all', ['!', ['has', 'is_link']], filter] as ExpressionFilterSpecification,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: roadPaint(color, 0.85, width),
  });

  // `name` is the local one: with a non-Latin script (`script` set) the English one reads better.
  const label: DataDrivenPropertyValueSpecification<string> = [
    'coalesce',
    ['get', `name:${language}`],
    ['case', ['has', 'script'], ['get', 'name:en'], ['get', 'name']],
    ['get', 'name'],
  ];
  const place = (
    id: string,
    filter: ExpressionFilterSpecification,
    zoom: { min: number; max?: number },
    look: { size: DataDrivenPropertyValueSpecification<number>; bold?: boolean; muted?: boolean },
  ) => ({
    id,
    type: 'symbol' as const,
    source: SOURCE,
    'source-layer': 'places',
    minzoom: zoom.min,
    maxzoom: zoom.max ?? 24,
    filter,
    layout: {
      'text-field': label,
      'text-font': look.bold ? BOLD : REGULAR,
      'text-size': look.size,
      'text-max-width': 8,
      'text-padding': 16,
      // The places meant for lower zooms first, then the most populated.
      'symbol-sort-key': [
        '-',
        ['*', ['get', 'min_zoom'], 100],
        ['coalesce', ['get', 'population_rank'], 0],
      ] as DataDrivenPropertyValueSpecification<number>,
    },
    paint: look.muted ? { ...textPaint(colors), 'text-color': colors.labelMuted } : textPaint(colors),
  });
  const country: ExpressionFilterSpecification = ['==', ['get', 'kind'], 'country'];
  const locality = (type: string, ...more: ExpressionFilterSpecification[]) =>
    ['all', ['==', ['get', 'kind_detail'], type], ...more] as ExpressionFilterSpecification;
  const town = (rank: number) =>
    locality('town', ['any', ['has', 'capital'], ['>=', ['get', 'population_rank'], rank]]);

  return {
    version: 8,
    projection: { type: options.projection },
    sources: {
      [SOURCE]: {
        type: 'vector',
        tiles: [`${OFFLINE_PROTOCOL}://${version}/{z}/{x}/{y}`],
        maxzoom: 6,
        attribution:
          '<a href="https://protomaps.com" target="_blank">Protomaps</a> ' +
          '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a> ' +
          'Natural Earth',
      },
      [RIVERS]: { type: 'geojson', data: options.rivers },
      ...overlaySources(options.night, options.eclipse),
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': colors.ocean } },
      { id: 'earth', type: 'fill', source: SOURCE, 'source-layer': 'earth', paint: { 'fill-color': colors.land } },
      fill('wood', 'landcover', colors.wood, 0.7, ['forest']),
      fill('ice', 'landcover', colors.ice, 0.9, ['glacier']),
      fill('park', 'landuse', colors.park, 0.25, ['national_park', 'nature_reserve', 'protected_area', 'park']),
      // The land cover has the built-up areas seen from far, enough beyond zoom 9, where the online map shows them.
      { ...fill('urban', 'landcover', colors.urban, 0.6, ['urban_area']), minzoom: 9 },
      // Below the water areas, which hide the centre lines crossing lakes.
      {
        id: 'waterway',
        type: 'line',
        source: RIVERS,
        minzoom: 5,
        filter: fromZoom(riversUpTo(5), 6, riversUpTo(6), 7, riversUpTo(7), 8, ['has', 'min_zoom']),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: riverPaint(colors),
      },
      {
        id: 'water',
        type: 'fill',
        source: SOURCE,
        'source-layer': 'water',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': waterColor(colors) },
      },
      ...nightLayers(colors),
      {
        id: 'coast',
        type: 'line',
        source: SOURCE,
        'source-layer': 'water',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: coastPaint(colors),
      },
      ...capLayers(colors),
      road('road-primary', detail('primary'), 8, colors.primary, ROAD_WIDTHS.primary),
      road('road-motorway', ['any', kind('highway'), detail('trunk')], 6, colors.motorway, ROAD_WIDTHS.motorway),
      {
        id: 'border-region',
        type: 'line',
        source: SOURCE,
        'source-layer': 'boundaries',
        minzoom: 4,
        filter: kind('region'),
        paint: regionBorderPaint(colors),
      },
      {
        id: 'border-country',
        type: 'line',
        source: SOURCE,
        'source-layer': 'boundaries',
        filter: kind('country'),
        paint: countryBorderPaint(colors),
      },
      ...(options.eclipse ? eclipseLayers(colors, REGULAR) : []),
      // Later layers win the collisions: the most important places come last.
      place('place-village', locality('village'), { min: 12 }, { size: 12, muted: true }),
      place('place-town', fromZoom(town(9), 9, town(7), 11, locality('town')), { min: 7 }, { size: 12 }),
      place(
        'place-city',
        fromZoom(locality('city', ['<=', ['get', 'min_zoom'], 4]), 6, locality('city')),
        { min: 4 },
        { size: byZoom(7.9, 13, 8, 14), bold: true },
      ),
      place(
        'place-country-major',
        ['all', country, ['<=', ['get', 'min_zoom'], 2]],
        { min: 2, max: 3 },
        { size: 12, bold: true },
      ),
      place('place-country', country, { min: 3, max: 7 }, { size: 13, bold: true }),
    ],
  };
}
