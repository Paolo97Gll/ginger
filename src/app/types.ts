import type { LocalDate, Place } from '../engine';
import type { Language } from '../i18n';

/** A place with everything the dashboard needs to compute and label solar data. */
export interface Location extends Place {
  /**
   * City name; for a GPS place the name of the nearest city (empty when there is none), which the UI turns into
   * "Near <city>" or a generic label.
   */
  name: string;
  /** Italian name of that city when the dataset has one. */
  nameIt?: string;
  /** IANA time zone id. */
  timezone: string;
  /**
   * `gps` follows the device, `city` is a named place (the cities dataset, an online search result, a named point),
   * `custom` is a bare point typed as coordinates: `name` then holds the nearest city ("" when none), like `gps`.
   */
  source: 'gps' | 'city' | 'custom';
}

/** What the centre of the Solar Wheel shows. */
export type HubData = 'position' | 'shadow' | 'transition' | 'none';

/** Reference for azimuth values. */
export type NorthMode = 'true' | 'magnetic';

/** Options that affect how the Solar Wheel and the azimuth values are computed and drawn. */
export interface WheelOptions {
  /** Draw the golden/blue hour arcs. */
  showMagicLight: boolean;
  north: NorthMode;
  hub: HubData;
  /** Horizon dip for observer elevation (also used by the engine for sunrise/sunset). */
  elevationCorrection: boolean;
}

/** All user settings, persisted on the device. `language` undefined means "follow the device". */
export interface Settings extends WheelOptions {
  language?: Language;
  /** Sound cue at the contacts in the "Eclipse in progress" screen. */
  eclipseSound: boolean;
  mapProjection: 'globe' | 'mercator';
}

/** Defaults of the settings. */
export const defaultSettings: Settings = {
  showMagicLight: true,
  north: 'true',
  hub: 'position',
  elevationCorrection: true,
  eclipseSound: false,
  mapProjection: 'globe',
};

/** Props of the `SolarWheel` component (`src/wheel/SolarWheel.tsx`). */
export interface SolarWheelProps {
  location: Location;
  /** Local calendar date drawn by the wheel. */
  date: LocalDate;
  /** Instant shown by the Sun marker and the hub (epoch ms). When exploring it is the chosen instant. Unused with `centre`. */
  now?: number;
  options: WheelOptions;
  /** Magnetic declination in degrees (east positive); only needed when `options.north` is `magnetic`. */
  magneticDeclination?: number;
  /** Rendered size in CSS pixels; defaults to the container width. */
  size?: number;
  /** When given, the Sun marker can be dragged or moved with the keyboard; called with the chosen instant. */
  onTimeChange?: (timeMs: number) => void;
  /**
   * Day view: the wheel of the whole date, with no Sun marker and this text in the hub instead of anything that
   * depends on the instant.
   */
  centre?: { value: string; caption: string };
}

/** Props of the `WheelDetail` screen (`src/wheel/WheelDetail.tsx`): the statistics and phases of one day. */
export interface WheelDetailProps {
  location: Location;
  date: LocalDate;
  options: WheelOptions;
  /** Magnetic declination in degrees (east positive); only needed when `options.north` is `magnetic`. */
  magneticDeclination?: number;
  /** The north is magnetic but the model can't be trusted here: true north is used and a notice says so. */
  magneticFallback?: boolean;
  onBack: () => void;
}
