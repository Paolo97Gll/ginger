import { Section, Segmented } from '../components/Controls';
import { formatAccuracy, formatPlaceDetail, formatPlaceTitle } from '../format';
import { type Language, useLanguage, useT } from '../i18n';
import { WheelOptions } from '../wheel/WheelOptions';
import { useLocationState } from './location';
import { MemoryCard } from './MemoryCard';
import { navigate } from './nav';
import { settingsStore, useSettings } from './settings';
import type { Settings } from './types';

type LanguageChoice = 'auto' | Language;

/**
 * PROVISIONAL Settings tab: the final design does not exist yet. It reuses the card language of the Today screen;
 * the options are the ones the dashboard and the Solar Wheel already consume (`Settings`).
 */
export default function SettingsTab() {
  const t = useT();
  const language = useLanguage();
  const settings = useSettings();
  const { location, gps, accuracy } = useLocationState();

  return (
    <div class="settings">
      <h1 class="title">{t('tab.settings')}</h1>

      {/* Two columns side by side on wide screens, each with its own heights; one after the other on narrow ones. */}
      <div class="settings-column">
        <Section title={t('settings.place')}>
          {location && <p class="setting-value">{formatPlaceTitle(location, language, t)}</p>}
          {location && formatPlaceDetail(location, language, t) && (
            <p class="setting-hint setting-place-detail">{formatPlaceDetail(location, language, t)}</p>
          )}
          {location?.source === 'gps' && gps === 'active' && accuracy !== undefined && (
            <p class="setting-hint setting-place-detail">{formatAccuracy(accuracy, language, t)}</p>
          )}
          <div class="welcome-actions">
            <button class="btn btn-secondary" onClick={() => navigate('places')}>
              {t('settings.changePlace')}
            </button>
          </div>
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

        <Section title={t('settings.map')}>
          <Segmented<Settings['mapProjection']>
            label={t('settings.map')}
            hideLabel
            value={settings.mapProjection}
            options={[
              { value: 'globe', label: t('settings.mapGlobe') },
              { value: 'mercator', label: t('settings.mapFlat') },
            ]}
            onChange={(mapProjection) => settingsStore.update({ mapProjection })}
          />
        </Section>

        <MemoryCard />
      </div>
      <div class="settings-column">
        <WheelOptions options={settings} onChange={(change) => settingsStore.update(change)} />
      </div>

      <div class="welcome-actions">
        <button class="btn btn-secondary" onClick={() => navigate('#settings/credits')}>
          {t('settings.credits')}
        </button>
      </div>
    </div>
  );
}
