import { useMemo } from 'preact/hooks';

import { navigate } from '../app/nav';
import type { Location } from '../app/types';
import { icons } from '../components/Icons';
import {
  distanceToLineKm,
  type EclipseCircumstances,
  type EclipseEntry,
  type EclipsePath,
  visibleMaximum,
} from '../eclipse';
import { eclipseId, getCatalog } from '../eclipses/catalog';
import { formatObscuration } from '../eclipses/format';
import { localDateOf } from '../engine';
import { EM_DASH, formatDayOffset, formatPlaceTitle, formatTime } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { formatUtcOffset } from './PointCard';

/** Within this share of the half width of the band (at least 2 km) a point is on the central line. */
const ON_LINE = 0.1;
const INDICATIVE_SECONDS = 30;

/** Where a point stands with respect to the path. */
function standing(
  place: Location,
  circumstances: EclipseCircumstances,
  path: EclipsePath,
): { key: TranslationKey; km?: number } {
  const { visible } = circumstances;
  if (circumstances.kind === 'none' || !visible) return { key: 'map.eclipse.notVisible' };
  const { kind } = visibleMaximum(circumstances);
  // Inside the band, but the central phase stays below the horizon.
  if (kind !== circumstances.kind) {
    return { key: circumstances.kind === 'annular' ? 'eclipse.hidden.annular' : 'eclipse.hidden.total' };
  }
  if (kind === 'partial') return { key: path.central.length ? 'map.eclipse.outside' : 'map.eclipse.partial' };
  if (!path.central.length) return { key: kind === 'total' ? 'eclipse.phase.total' : 'eclipse.phase.annular' };
  const distance = distanceToLineKm(place, path.central);
  const halfWidth = (distanceToLineKm(place, path.north) + distanceToLineKm(place, path.south)) / 2;
  return distance <= Math.max(2, ON_LINE * halfWidth)
    ? { key: 'map.eclipse.onLine' }
    : { key: 'map.eclipse.fromLine', km: Math.round(distance) };
}

/** "6m 23s" or "48s". */
function formatShort(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${String(seconds % 60).padStart(2, '0')}s` : `${seconds}s`;
}

/** Card of a point tapped on the map of an eclipse: what is seen there, in its local time. */
export function EclipseCard(props: {
  entry: EclipseEntry;
  path: EclipsePath;
  place: Location;
  onDetail: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const language = useLanguage();
  const { entry, path, place } = props;
  const circumstances = useMemo(() => getCatalog().circumstances(entry.index, place), [entry, place]);
  const { c1, c2, c3, max } = circumstances;
  const seen = visibleMaximum(circumstances);
  const { kind } = seen;
  const status = useMemo(() => standing(place, circumstances, path), [place, circumstances, path]);
  const visible = kind !== 'none' && circumstances.visible;
  const central = kind === 'total' || kind === 'annular';
  const zone = place.timezone;
  const date = max ? localDateOf(max.time, zone) : entry.record;

  const contact = (label: TranslationKey, at: EclipseCircumstances['c1'], sub: string) => (
    <div class="map-cell">
      <div class="cell-label">{t(label)}</div>
      <div class="map-cell-value">{at.clamped ? EM_DASH : formatTime(at.time, zone)}</div>
      <div class="map-cell-sub">
        {at.sunUp ? sub : t('map.eclipse.sunDown')} {!at.clamped && formatDayOffset(at.time, date, zone, t)}
      </div>
    </div>
  );

  return (
    <section class="card map-card map-point">
      <div class="map-point-head">
        <div>
          <h2 class="map-point-name">{formatPlaceTitle(place, language, t)}</h2>
          <p class="muted">
            {t(status.key).replace('{km}', String(status.km))} ·{' '}
            {formatUtcOffset(max?.time ?? path.greatest.time, zone)}
          </p>
        </div>
        <button class="icon-btn map-close" aria-label={t('map.close')} onClick={props.onClose}>
          {icons.close}
        </button>
      </div>
      {visible ? (
        <div class="map-cells">
          {contact('map.eclipse.start', c1, t('eclipse.kind.partial'))}
          {contact(
            'eclipse.max',
            max,
            t('map.eclipse.sunAt').replace('{n}', String(Math.round(max.sun.apparentElevation))),
          )}
          <div class="map-cell">
            <div class="cell-label">
              {t(
                central
                  ? kind === 'total'
                    ? 'eclipse.totalDuration'
                    : 'eclipse.annularDuration'
                  : 'eclipse.obscuration',
              )}
            </div>
            <div class="map-cell-value">
              {!central
                ? formatObscuration(seen.obscuration, language)
                : c2.clamped || c3.clamped
                  ? EM_DASH
                  : formatShort(circumstances.centralDuration)}
            </div>
            <div class="map-cell-sub">
              {central
                ? c2.sunUp && c3.sunUp
                  ? t('map.eclipse.duration')
                  : t('map.eclipse.sunDown')
                : t(
                    seen.at === null
                      ? 'map.eclipse.atMax'
                      : seen.at === 'sunset'
                        ? 'eclipse.atSunsetSub'
                        : 'eclipse.atSunriseSub',
                  )}
            </div>
          </div>
        </div>
      ) : (
        <p class="muted">{t(kind === 'none' ? 'eclipse.seenSub.none' : 'eclipse.sunBelow')}</p>
      )}
      {circumstances.uncertaintySeconds > INDICATIVE_SECONDS && (
        <p class="muted">
          {t('eclipse.indicative').replace('{n}', String(Math.round(circumstances.uncertaintySeconds)))}
        </p>
      )}
      <div class="map-actions">
        <button
          class="btn btn-primary"
          onClick={() => {
            props.onDetail();
            navigate(`eclipses/${eclipseId(entry.record)}/point`);
          }}
        >
          {t('map.eclipse.detail')}
        </button>
      </div>
    </section>
  );
}
