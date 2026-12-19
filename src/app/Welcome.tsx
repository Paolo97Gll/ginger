import { useState } from 'preact/hooks';

import { useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { CitySearch } from './CitySearch';
import { type GpsStatus, locationStore } from './location';

const messages: Record<Exclude<GpsStatus, 'active'>, { title: TranslationKey; body: TranslationKey }> = {
  off: { title: 'welcome.title', body: 'welcome.body' },
  locating: { title: 'welcome.title', body: 'welcome.body' },
  denied: { title: 'denied.title', body: 'denied.body' },
  unavailable: { title: 'unavailable.title', body: 'unavailable.body' },
  error: { title: 'error.title', body: 'error.body' },
};

/**
 * Screen shown while the app has no place: first launch, permission denied, position unavailable or a generic
 * error. The GPS is started only by the button (a user gesture), never on mount; a city search is the alternative.
 */
export function Welcome(props: { status: GpsStatus }) {
  const t = useT();
  const [searching, setSearching] = useState(false);
  const message = messages[props.status === 'active' ? 'off' : props.status];
  const locating = props.status === 'locating' || props.status === 'active';
  const failed = props.status === 'denied' || props.status === 'unavailable' || props.status === 'error';

  return (
    <section class="welcome">
      <h1 class="title">{t(message.title)}</h1>
      <p class="welcome-body">{t(message.body)}</p>
      <div class="welcome-actions">
        <button class="btn btn-primary" disabled={locating} onClick={() => locationStore.startGps()}>
          {locating ? t('welcome.locating') : failed ? t('welcome.retry') : t('welcome.useLocation')}
        </button>
        {!searching && (
          <button class="btn btn-secondary" onClick={() => setSearching(true)}>
            {t('welcome.searchCity')}
          </button>
        )}
      </div>
      {searching && <CitySearch onPick={(city) => locationStore.selectCity(city)} />}
    </section>
  );
}
