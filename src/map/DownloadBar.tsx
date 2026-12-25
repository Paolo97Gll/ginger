import { useStore } from '../app/store';
import { useT } from '../i18n';
import { offlineMapStore } from './offlineMap';

/** Progress of the offline map download, as a pill over the map. Nothing when there is nothing to download. */
export function DownloadBar() {
  const t = useT();
  const { status, done, total } = useStore(offlineMapStore);
  if (!total || (status !== 'downloading' && status !== 'waiting')) return null;
  const percent = Math.floor((done / total) * 100);
  const label = t(status === 'waiting' ? 'map.offlinePaused' : 'map.offlineDownload');
  return (
    <div class="map-download" role="progressbar" aria-label={label} aria-valuenow={percent}>
      <span class="map-download-fill" style={{ width: `${percent}%` }} />
      <span class="map-download-text">
        {label} <span class="map-mono">{percent}%</span>
      </span>
    </div>
  );
}
