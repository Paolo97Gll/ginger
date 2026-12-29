import { useEffect, useState } from 'preact/hooks';

import { Section } from '../components/Controls';
import { formatBytes } from '../format';
import { useLanguage, useT } from '../i18n';
import { offlineMapStore } from '../map/offlineMap';
import { appCacheSize, deviceUsage } from './memory';
import { useOfflineReady } from './offline';
import { useStore } from './store';

/** Settings card: what the app stores on the device, and the manual start of the offline map download. */
export function MemoryCard() {
  const t = useT();
  const language = useLanguage();
  const offlineReady = useOfflineReady();
  const { status, done, total, archive, failure } = useStore(offlineMapStore);
  const [sizes, setSizes] = useState<{ app?: number; device?: number }>({});
  // Measured again when something was stored.
  useEffect(() => {
    let shown = true;
    void Promise.all([appCacheSize(), deviceUsage()]).then(([app, device]) => shown && setSizes({ app, device }));
    return () => {
      shown = false;
    };
  }, [offlineReady, status, archive]);

  const downloading = status === 'downloading';
  const percent = total ? Math.floor((done / total) * 100) : 0;
  const mapState = downloading
    ? `${t('map.offlineDownload')} ${percent}%`
    : status === 'unavailable'
      ? t('memory.mapUnavailable')
      : failure
        ? t('map.offlineFailed')
        : archive
          ? t('today.offlineReady')
          : t('memory.mapMissing');
  const canDownload = !downloading && status !== 'unavailable' && (!!failure || !archive);

  return (
    <Section title={t('settings.memory')}>
      <div class="setting memory-row">
        <span class="setting-text">
          <span class="setting-label">{t('memory.app')}</span>
          <span class="setting-hint">{offlineReady ? t('today.offlineReady') : t('today.offlinePreparing')}</span>
          <span class="setting-hint">{t('memory.appHint')}</span>
        </span>
        <span>{formatBytes(sizes.app, language)}</span>
      </div>
      <div class="setting memory-row">
        <span class="setting-text">
          <span class="setting-label">{t('memory.map')}</span>
          <span class="setting-hint" role="status">
            {mapState}
          </span>
          {canDownload && (
            <span class="welcome-actions">
              <button class="btn btn-secondary" onClick={() => void offlineMapStore.sync(true)}>
                {t(failure ? 'common.retry' : 'memory.download')}
              </button>
            </span>
          )}
        </span>
        <span>{formatBytes(archive ? archive.tiles.size + archive.rivers.size : undefined, language)}</span>
      </div>
      <div class="setting memory-row">
        <span class="setting-label">{t('memory.total')}</span>
        <span>{formatBytes(sizes.device, language)}</span>
      </div>
      <p class="setting-hint">{t('memory.note')}</p>
    </Section>
  );
}
