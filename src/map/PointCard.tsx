import { useMemo, useState } from 'preact/hooks';

import { useMagneticDeclination } from '../app/declination';
import { favoritesStore, useFavorites } from '../app/favorites';
import { locationStore } from '../app/location';
import { navigate } from '../app/nav';
import { useSettings } from '../app/settings';
import { absenceOf, eventsFor, lightLeftAt, sunAt } from '../app/today';
import type { Location } from '../app/types';
import { icons } from '../components/Icons';
import { MagneticNotice } from '../components/MagneticNotice';
import { type EventResult, lightPhaseForElevation, localDateOf, utcOffsetMs } from '../engine';
import {
  azimuthFor,
  EM_DASH,
  formatAzimuth,
  formatCoordinates,
  formatDayOffset,
  formatPlaceTitle,
  formatTime,
} from '../format';
import { useLanguage, useT } from '../i18n';
import { PHASE_COLOR } from './status';

/** "UTC+1", "UTC+5:30". */
export function formatUtcOffset(timeMs: number, timeZone: string): string {
  const minutes = Math.round(utcOffsetMs(timeMs, timeZone) / 60_000);
  const hours = Math.trunc(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `UTC${minutes < 0 ? '−' : '+'}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

/** "3 h 20" or "43 min". */
function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `${minutes} min` : `${hours} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** Card of a tapped point or favorite at the shown instant. */
export function PointCard(props: { place: Location; instant: number; onClose: () => void }) {
  const t = useT();
  const language = useLanguage();
  const settings = useSettings();
  const favorites = useFavorites();
  const { place, instant } = props;
  const [duplicate, setDuplicate] = useState<Location | null>(null);
  const magneticNorth = useMagneticDeclination(place, settings.north, instant);
  const zone = place.timezone;
  const options = { elevationCorrection: settings.elevationCorrection };
  const date = localDateOf(instant, zone);
  const day = eventsFor(place, date, options);
  const sun = sunAt(place, instant);
  const phase = lightPhaseForElevation(sun.geometric);
  const left = useMemo(() => lightLeftAt(place, instant, options), [place, instant, settings.elevationCorrection]);
  const azimuth = (degrees: number) => formatAzimuth(azimuthFor(degrees, magneticNorth.degrees));
  const absence = absenceOf(day.events.sunrise, day.events.sunset);
  const saved = favorites.includes(place);

  function add(force: boolean) {
    const near = favoritesStore.findNear(place);
    if (near && !force) {
      setDuplicate(near);
      return;
    }
    favoritesStore.add(place);
    setDuplicate(null);
  }

  function open() {
    locationStore.selectPlace(place);
    navigate('#today');
  }

  const event = (label: 'sun.sunrise' | 'sun.sunset', result: EventResult) => (
    <div class="map-cell">
      <div class="cell-label">{t(label)}</div>
      <div class="map-cell-value">{result.kind === 'time' ? formatTime(result.time, zone) : EM_DASH}</div>
      <div class="map-cell-sub">
        {result.kind === 'time'
          ? `${t('map.az')} ${azimuth(sunAt(place, result.time).azimuth)} ${formatDayOffset(result.time, date, zone, t)}`
          : absence && t(absence === 'polarNight' ? 'map.polarNight' : 'map.midnightSun')}
      </div>
    </div>
  );

  const title = formatPlaceTitle(place, language, t);
  const coordinates = formatCoordinates(place, language);
  const elevation = place.elevation === undefined ? [] : [`${Math.round(place.elevation)} m`];

  return (
    <section class="card map-card map-point">
      <div class="map-point-head">
        <div>
          <h2 class="map-point-name">{title}</h2>
          <p class="muted">
            {[...(title === coordinates ? [] : [coordinates]), ...elevation, formatUtcOffset(instant, zone)].join(
              ' · ',
            )}
          </p>
        </div>
        <button class="icon-btn map-close" aria-label={t('map.close')} onClick={props.onClose}>
          {icons.close}
        </button>
      </div>
      <div class="map-point-sun">
        <span class="map-phase">
          <span class="map-dot" style={{ background: PHASE_COLOR[phase] }} aria-hidden="true" />
          {t(`wheel.phase.${phase}`)}
        </span>
        <span class="map-mono muted">
          {`${t('map.alt')} ${Math.round(sun.elevation)}° · ${t('map.az')} ${azimuth(sun.azimuth)}`}
        </span>
      </div>
      <div class="map-cells">
        {event('sun.sunrise', day.events.sunrise)}
        {event('sun.sunset', day.events.sunset)}
        <div class="map-cell">
          <div class="cell-label">{t('map.light')}</div>
          <div class="map-cell-value">
            {left.kind === 'dusk' || left.kind === 'dawn' ? formatDuration(left.target - instant) : EM_DASH}
          </div>
          <div class="map-cell-sub">
            {left.kind === 'dusk'
              ? t('map.toDusk')
              : left.kind === 'dawn'
                ? t('map.toDawn')
                : t(
                    left.kind === 'polarNight'
                      ? 'map.polarNight'
                      : left.kind === 'midnightSun'
                        ? 'map.midnightSun'
                        : 'map.whiteNight',
                  )}
          </div>
        </div>
      </div>
      <MagneticNotice show={magneticNorth.fallback} />
      {duplicate && (
        <p class="notice" role="status">
          {t('places.duplicate').replace('{name}', formatPlaceTitle(duplicate, language, t))}
        </p>
      )}
      <div class="map-actions">
        {duplicate ? (
          <>
            <button class="btn btn-primary" onClick={() => add(true)}>
              {t('places.addAnyway')}
            </button>
            <button class="btn btn-secondary" onClick={() => setDuplicate(null)}>
              {t('places.cancel')}
            </button>
          </>
        ) : (
          <>
            <button class="btn btn-primary" onClick={open}>
              {t('map.openToday')}
            </button>
            <button class="btn btn-secondary" disabled={saved} onClick={() => add(false)}>
              {icons.star}
              {t(saved ? 'map.inFavorites' : 'places.favorites')}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
