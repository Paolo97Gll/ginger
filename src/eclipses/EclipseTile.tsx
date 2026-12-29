import './eclipses.css';

import { useInstant } from '../app/clock';
import { navigate } from '../app/nav';
import type { Location } from '../app/types';
import { useDerived } from '../app/useDerived';
import { icons } from '../components/Icons';
import { Value } from '../components/Value';
import { type EclipseCircumstances, eclipseStateAt, visibleMaximum } from '../eclipse';
import { localDateOf } from '../engine';
import { EM_DASH } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { eclipseId, getCatalog } from './catalog';
import {
  formatContactDelta,
  formatDuration,
  formatEclipseDate,
  formatObscuration,
  formatSeenObscuration,
} from './format';

const DAY_MS = 86_400_000;

const TYPE_KEYS: Record<string, TranslationKey> = {
  total: 'eclipse.type.total',
  annular: 'eclipse.type.annular',
  hybrid: 'eclipse.type.hybrid',
  partial: 'eclipse.type.partial',
};

/** Seconds-accurate countdown to the first contact. */
function Countdown(props: { target: number; frozen?: number }) {
  const t = useT();
  const now = useInstant(props.frozen, 1000);
  return (
    <>
      <span class="value-num eclipse-tile-countdown">{formatContactDelta(props.target - now, t)}</span>
      <span class="cell-sub">{t('eclipse.toFirstContact')}</span>
    </>
  );
}

/** Obscuration right now (or at the explored instant), once a second while the eclipse is in progress. */
function LiveObscuration(props: { circumstances: EclipseCircumstances; frozen?: number }) {
  const t = useT();
  const language = useLanguage();
  const state = eclipseStateAt(props.circumstances, useInstant(props.frozen, 1000));
  if (!state.sunUp) return <span class="cell-sub">{t('eclipse.sunDown')}</span>;
  return (
    <>
      <span class="tag tag-live">{t('eclipse.inProgress')}</span>
      <Value value={formatObscuration(state.obscuration, language)} />
      <span class="cell-sub">{t('eclipse.obscuration')}</span>
    </>
  );
}

/**
 * "Solar Eclipses" tile: the next eclipse visible from the place, found once and kept until its last contact. The
 * header opens the list, the body opens the detail of the eclipse. `instant` is the explored instant: the eclipse is the
 * next one after it, and the countdown and the progress refer to it (nothing ticks); without it the tile is live.
 */
export default function EclipseTile(props: { location: Location; instant?: number }) {
  const t = useT();
  const language = useLanguage();
  const { location } = props;
  const now = useInstant(props.instant, 60_000);
  const key = `${location.latitude}|${location.longitude}|${location.elevation}`;
  const next = useDerived(
    key,
    now,
    () => getCatalog().next(location, now),
    (value) => (value ? value.circumstances.c4.time + 1 : now + DAY_MS),
  );

  const circumstances = next?.circumstances;
  const inProgress = circumstances ? now >= circumstances.c1.time && now <= circumstances.c4.time : false;
  const inSky = inProgress && eclipseStateAt(circumstances, now).sunUp;
  const seen = circumstances ? visibleMaximum(circumstances) : undefined;

  return (
    <div class={inSky ? 'cell cell-span eclipse-card eclipse-card-live' : 'cell cell-span eclipse-card'}>
      <button class="card-head" aria-label={t('eclipse.tile.open')} onClick={() => navigate('eclipses')}>
        <span class="cell-label">{t('eclipse.tile')}</span>
        <span class="chevron">{icons.next}</span>
      </button>
      {next ? (
        <button class="eclipse-tile-body" onClick={() => navigate(`eclipses/${eclipseId(next.entry.record)}`)}>
          <span class="eclipse-tile-text">
            <span class="eclipse-tile-name">{t(TYPE_KEYS[next.entry.category])}</span>
            <span class="cell-sub">
              {formatEclipseDate(localDateOf(circumstances.max.time, location.timezone), language)}
            </span>
            <span class="cell-sub">
              {t(`eclipse.seen.${seen.kind}` as TranslationKey)}
              {seen.kind === 'partial'
                ? ` · ${formatSeenObscuration(seen, language, t)}`
                : ` · ${formatDuration(circumstances.centralDuration)}`}
            </span>
          </span>
          <span class="eclipse-tile-side">
            {inProgress ? (
              <LiveObscuration circumstances={circumstances} frozen={props.instant} />
            ) : (
              <Countdown target={circumstances.c1.time} frozen={props.instant} />
            )}
          </span>
        </button>
      ) : (
        <div class="eclipse-tile-empty">
          <Value value={EM_DASH} />
          <span class="cell-sub">{t('eclipse.tile.none')}</span>
        </div>
      )}
    </div>
  );
}
