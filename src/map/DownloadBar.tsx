import { navigate } from '../app/nav';
import { useStore } from '../app/store';
import { icons } from '../components/Icons';
import { useT } from '../i18n';
import { offlineMapStore } from './offlineMap';

/**
 * Over the map: progress of the offline map download as a pill, or a closable banner when it failed. Nothing otherwise.
 */
export function DownloadBar() {
  const t = useT();
  const { status, done, total, failure } = useStore(offlineMapStore);
  if (failure === 'new') {
    return (
      <div class="notice map-message map-failed" role="status">
        <span>{t('map.offlineFailed')}</span>
        <button class="btn btn-secondary" onClick={() => navigate('settings')}>
          {t('tab.settings')}
        </button>
        <button class="icon-btn" aria-label={t('map.close')} onClick={() => offlineMapStore.dismissFailure()}>
          {icons.close}
        </button>
      </div>
    );
  }
  if (!total || status !== 'downloading') return null;
  const percent = Math.floor((done / total) * 100);
  const label = t('map.offlineDownload');
  return (
    <div class="map-download" role="progressbar" aria-label={label} aria-valuenow={percent}>
      <span class="map-download-fill" style={{ width: `${percent}%` }} />
      <span class="map-download-text">
        {label} <span class="map-mono">{percent}%</span>
      </span>
    </div>
  );
}
