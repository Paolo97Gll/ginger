import { useState } from 'preact/hooks';

import { Section, Segmented } from '../components/Controls';
import { formatPlaceDetail, formatPlaceTitle } from '../format';
import { type Language, useLanguage, useT } from '../i18n';
import { WheelOptions } from '../wheel/WheelOptions';
import { CitySearch } from './CitySearch';
import { locationStore, useLocationState } from './location';
import { settingsStore, useSettings } from './settings';

type LanguageChoice = 'auto' | Language;

/**
 * PROVISIONAL Settings tab: the final design does not exist yet. It reuses the card language of the Today screen;
 * the options are the ones the dashboard and the Solar Wheel already consume (`Settings`).
 */
export default function SettingsTab() {
  const t = useT();
  const language = useLanguage();
  const settings = useSettings();
  const { location, gps } = useLocationState();
  const [searching, setSearching] = useState(false);

  return (
    <div class="settings">
      <h1 class="title">{t('tab.settings')}</h1>

      <Section title={t('settings.place')}>
        {location && <p class="setting-value">{formatPlaceTitle(location, language, t)}</p>}
        {location && formatPlaceDetail(location, language, t) && (
          <p class="setting-hint setting-place-detail">{formatPlaceDetail(location, language, t)}</p>
        )}
        <div class="welcome-actions">
          <button class="btn btn-primary" disabled={gps === 'locating'} onClick={() => locationStore.startGps()}>
            {gps === 'locating' ? t('welcome.locating') : t('welcome.useLocation')}
          </button>
          {!searching && (
            <button class="btn btn-secondary" onClick={() => setSearching(true)}>
              {t('settings.changePlace')}
            </button>
          )}
        </div>
        {gps === 'denied' && <p class="muted">{t('denied.body')}</p>}
        {(gps === 'unavailable' || gps === 'error') && <p class="muted">{t('unavailable.body')}</p>}
        {searching && (
          <CitySearch
            onPick={(city) => {
              locationStore.selectCity(city);
              setSearching(false);
            }}
          />
        )}
      </Section>

      <Section title={t('settings.language')}>
        <Segmented<LanguageChoice>
          label={t('settings.language')}
          hideLabel
          value={settings.language ?? 'auto'}
          options={[
            { value: 'auto', label: t('settings.langAuto') },
            { value: 'en', label: t('settings.langEn') },
            { value: 'it', label: t('settings.langIt') },
          ]}
          onChange={(value) => settingsStore.update({ language: value === 'auto' ? undefined : value })}
        />
      </Section>

      <WheelOptions options={settings} onChange={(change) => settingsStore.update(change)} />
    </div>
  );
}
