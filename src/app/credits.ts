import type { TranslationKey } from '../i18n/en';

/** A data source or component the app relies on. The README "Credits" section is the source of truth for the URLs. */
export interface Credit {
  name: string;
  url: string;
  /** Short translated line saying what the source is used for. */
  usedFor: TranslationKey;
  /** Author or owner. */
  author: string;
  license: string;
}

/** Sources shown by the Credits screen. */
export const credits: Credit[] = [
  {
    name: 'GeoNames',
    url: 'https://www.geonames.org/',
    usedFor: 'credits.geonames',
    author: 'GeoNames',
    license: 'CC BY 4.0',
  },
  {
    name: 'Open-Meteo',
    url: 'https://open-meteo.com/',
    usedFor: 'credits.openMeteo',
    author: 'Open-Meteo (geocoding data based on GeoNames)',
    license: 'CC BY 4.0',
  },
  {
    name: 'timezone-boundary-builder',
    url: 'https://github.com/evansiroky/timezone-boundary-builder',
    usedFor: 'credits.tzBoundary',
    author: 'Evan Siroky (ODbL), @photostructure/tz-lookup',
    license: 'ODbL, CC0',
  },
  {
    name: 'World Magnetic Model WMM2025',
    url: 'https://www.ncei.noaa.gov/products/world-magnetic-model',
    usedFor: 'credits.wmm',
    author: 'NOAA/NCEI, British Geological Survey',
    license: 'Free use (NOAA/NCEI)',
  },
  {
    name: 'VSOP87D',
    url: 'https://ftp.imcce.fr/pub/ephem/planets/vsop87/',
    usedFor: 'credits.vsop',
    author: 'P. Bretagnon, G. Francou (IMCCE / Paris Observatory)',
    license: 'No licence stated; published freely by IMCCE',
  },
  {
    name: 'Eclipse Predictions',
    url: 'https://eclipse.gsfc.nasa.gov/SEcat5/beselm.html',
    usedFor: 'credits.eclipses',
    author: 'Fred Espenak (NASA GSFC), Besselian elements by Jean Meeus, from NASA/TP-2006-214141',
    license: 'Free use with acknowledgment',
  },
  {
    name: 'OpenFreeMap',
    url: 'https://openfreemap.org/',
    usedFor: 'credits.openFreeMap',
    author: 'OpenFreeMap, data © OpenStreetMap contributors',
    license: 'ODbL (data)',
  },
  {
    name: 'OpenMapTiles',
    url: 'https://openmaptiles.org/',
    usedFor: 'credits.openMapTiles',
    author: '© OpenMapTiles',
    license: 'CC BY 4.0 (schema)',
  },
  {
    name: 'Mapterhorn',
    url: 'https://mapterhorn.com/attribution',
    usedFor: 'credits.mapterhorn',
    author: 'Mapterhorn, from open elevation data',
    license: 'Various open-data licences, one per source',
  },
  {
    name: 'MapLibre GL JS',
    url: 'https://maplibre.org/',
    usedFor: 'credits.maplibre',
    author: 'MapLibre contributors',
    license: 'BSD 3-Clause',
  },
  {
    name: 'Protomaps',
    url: 'https://protomaps.com/',
    usedFor: 'credits.protomaps',
    author: 'Protomaps, OpenStreetMap contributors',
    license: 'ODbL',
  },
  {
    name: 'Natural Earth',
    url: 'https://www.naturalearthdata.com/',
    usedFor: 'credits.naturalEarth',
    author: 'Natural Earth',
    license: 'Public domain',
  },
  {
    name: 'Manrope',
    url: 'https://fonts.google.com/specimen/Manrope',
    usedFor: 'credits.fonts',
    author: 'The Manrope Project Authors',
    license: 'SIL OFL 1.1',
  },
  {
    name: 'JetBrains Mono',
    url: 'https://www.jetbrains.com/lp/mono/',
    usedFor: 'credits.fonts',
    author: 'The JetBrains Mono Project Authors',
    license: 'SIL OFL 1.1',
  },
];
