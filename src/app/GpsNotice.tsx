import { useT } from '../i18n';
import { type GpsStatus, locationStore } from './location';
import type { Location } from './types';

/** A GPS place with no position coming in (not while locating). */
export const isGpsStale = (location: Location, gps: GpsStatus): boolean =>
  location.source === 'gps' && gps !== 'active' && gps !== 'locating';

/** Says that the GPS is not delivering, with a button to start it again. */
export function GpsNotice() {
  const t = useT();
  return (
    <div class="notice gps-notice" role="status">
      <span>{t('today.gpsUnavailable')}</span>
      <button class="btn btn-secondary" onClick={() => locationStore.startGps()}>
        {t('common.retry')}
      </button>
    </div>
  );
}
