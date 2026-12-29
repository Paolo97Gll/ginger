import './live/live.css';
import './sky/sky.css';

import { useEffect, useMemo } from 'preact/hooks';

import { useNow } from '../app/clock';
import { GpsNotice, isGpsStale } from '../app/GpsNotice';
import { useLocationState } from '../app/location';
import { useSettings } from '../app/settings';
import { settingsStore } from '../app/settings';
import type { Location } from '../app/types';
import { Toggle } from '../components/Controls';
import { icons } from '../components/Icons';
import { Cell, Value } from '../components/Value';
import {
  CONTACT_ORDER,
  type ContactType,
  type EclipseCircumstances,
  eclipseSkyAt,
  eclipseStateAt,
  visibleMaximum,
} from '../eclipse';
import { EM_DASH, formatPlaceLine, formatPlaceTitle, formatSignedDegrees, formatTime } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { formatMagnitude, formatObscuration } from './format';
import { beeper } from './live/beeper';
import { CueScheduler } from './live/cues';
import { differentDeviceZone, formatDistance, timeZoneName } from './live/format';
import { useWakeLock } from './live/wakeLock';
import { moonOffset } from './sky/layout';
import { DiscView } from './sky/SkyView';

/** Props of the "Eclipse in progress" screen. */
export interface EclipseLiveProps {
  circumstances: EclipseCircumstances;
  location: Location;
  onClose: () => void;
}

/** Points of the Moon's track drawn on the enlarged view. */
const TRACK_SAMPLES = 60;

const CONTACT_LABELS: Record<ContactType, Record<'total' | 'annular', TranslationKey>> = {
  c1: { total: 'live.contact.c1', annular: 'live.contact.c1' },
  c2: { total: 'live.contact.c2.total', annular: 'live.contact.c2.annular' },
  max: { total: 'live.contact.max', annular: 'live.contact.max' },
  c3: { total: 'live.contact.c3.total', annular: 'live.contact.c3.annular' },
  c4: { total: 'live.contact.c4', annular: 'live.contact.c4' },
};

/** "Eclipse in progress": live clock, phase, countdowns to the contacts, obscuration and an optional sound cue. */
export default function EclipseLive(props: EclipseLiveProps) {
  const { circumstances, location } = props;
  const t = useT();
  const language = useLanguage();
  const now = useNow(1000);
  const settings = useSettings();
  const wakeLock = useWakeLock();
  const stale = isGpsStale(location, useLocationState().gps);
  const scheduler = useMemo(() => new CueScheduler(circumstances), [circumstances]);
  // Where the Moon's centre goes across the Sun from C1 to C4: fixed for the eclipse, so computed once.
  const track = useMemo(() => {
    const first = circumstances.c1?.time ?? 0;
    const span = (circumstances.c4?.time ?? 0) - first;
    const points = [];
    for (let i = 0; i <= TRACK_SAMPLES; i++) {
      const sky = eclipseSkyAt(circumstances, first + (span * i) / TRACK_SAMPLES);
      if (sky) points.push(moonOffset(sky.separation, sky.vertexAngle, 1));
    }
    return points;
  }, [circumstances]);

  // Sound cues are driven by the shared clock tick.
  useEffect(() => {
    if (!settings.eclipseSound) return;
    for (const cue of scheduler.poll(now)) beeper.play(cue);
  }, [now, scheduler, settings.eclipseSound]);
  useEffect(() => () => beeper.close(), []);

  const state = eclipseStateAt(circumstances, now);
  const zone = location.timezone;
  const central = circumstances.kind === 'annular' ? 'annular' : 'total';
  const label = (type: ContactType) => t(CONTACT_LABELS[type][central]);
  const deviceZone = differentDeviceZone(now, zone);
  const start = circumstances.c1?.time ?? 0;
  const span = (circumstances.c4?.time ?? 0) - start;

  const phaseKey: Record<typeof state.phase, TranslationKey> = {
    none: 'live.phase.none',
    before: 'live.phase.before',
    partial: 'live.phase.partial',
    central: central === 'annular' ? 'live.phase.annular' : 'live.phase.total',
    after: 'live.phase.after',
  };
  // A totality that stays below the horizon never allows the filters off.
  const seen = circumstances.visible ? visibleMaximum(circumstances).kind : 'none';
  const safetyKey: TranslationKey =
    state.phase === 'central' && seen === 'total'
      ? 'live.safety.totalNow'
      : `live.safety.${seen === 'none' ? 'partial' : seen}`;
  const active = state.phase === 'partial' || state.phase === 'central';
  // The enlarged Sun and Moon follow the clock; outside the eclipse there is nothing to show.
  const sky = active ? eclipseSkyAt(circumstances, now) : null;

  return (
    <section class="detail live" onClick={() => settings.eclipseSound && void beeper.unlock()}>
      <header class="detail-head">
        <button class="icon-btn" aria-label={t('nav.back')} onClick={props.onClose}>
          {icons.prev}
        </button>
        <div class="detail-title">
          <h1 class="title">{t('live.title')}</h1>
          <p class="subtitle">
            {stale ? formatPlaceLine(location, language, t, true) : formatPlaceTitle(location, language, t)}
          </p>
        </div>
      </header>

      {stale && <GpsNotice />}

      <div class="live-clock">
        <time class="live-time" dateTime={new Date(now).toISOString()}>
          {formatTime(now, zone, true)}
        </time>
        <div class="live-zone">{timeZoneName(now, zone, language)}</div>
        {deviceZone && (
          <div class="live-zone">
            {t('live.deviceTime')} {formatTime(now, deviceZone, true)} · {deviceZone}
          </div>
        )}
      </div>

      {settings.eclipseSound && !beeper.ready && (
        <p class="notice" role="status">
          {t('live.soundLocked')}
        </p>
      )}

      <div class="live-phase" aria-live="polite">
        <div class="live-phase-name">{t(phaseKey[state.phase])}</div>
        {state.next && (
          <>
            <div class="live-next">{t('live.next').replace('{contact}', label(state.next.type))}</div>
            <div class="live-countdown">{formatDistance('{t}', state.next.time - now)}</div>
          </>
        )}
        {!state.next && state.last && (
          <div class="live-next">
            {t('live.last').replace('{contact}', label(state.last.type))} ·{' '}
            {formatDistance(t('live.ago'), state.last.elapsed)}
          </div>
        )}
      </div>

      {span > 0 && (
        <div
          class="live-progress"
          role="progressbar"
          aria-label={t('live.progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(state.progress * 100)}
        >
          <div class="live-progress-fill" style={{ width: `${state.progress * 100}%` }} />
          {CONTACT_ORDER.map((type) => {
            const contact = circumstances[type];
            if (!contact || contact.clamped) return null;
            return (
              <span
                key={type}
                class={`live-marker live-marker-${type}`}
                style={{ left: `${((contact.time - start) / span) * 100}%` }}
              />
            );
          })}
        </div>
      )}

      <div class="cells cells-current">
        <Cell label={t('live.obscuration')}>
          <Value value={active ? formatObscuration(state.obscuration, language) : EM_DASH} />
        </Cell>
        <Cell label={t('live.magnitude')}>
          <Value value={active ? formatMagnitude(state.magnitude, language) : EM_DASH} />
        </Cell>
        <Cell label={t('live.altitude')} sub={state.sunElevation < 0 ? t('live.belowHorizon') : undefined}>
          <Value value={formatSignedDegrees(state.sunElevation)} />
        </Cell>
      </div>

      <section class="card live-contacts">
        <h2>{t('live.contacts')}</h2>
        <ul class="live-list">
          {CONTACT_ORDER.map((type) => {
            const contact = circumstances[type];
            if (!contact || contact.clamped) return null;
            const distance = contact.time - now;
            const past = distance < 0;
            const next = state.next?.type === type;
            return (
              <li key={type} class={`live-row${past ? ' is-past' : ''}${next ? ' is-next' : ''}`}>
                <span class="live-row-name">{label(type)}</span>
                <span class="live-row-time">{formatTime(contact.time, zone, true)}</span>
                <span class="live-row-distance">{formatDistance(t(past ? 'live.ago' : 'live.in'), distance)}</span>
                {!contact.sunUp && <span class="live-row-note">{t('live.notVisible')}</span>}
              </li>
            );
          })}
        </ul>
      </section>

      {sky && (
        <section class="card live-disc">
          <h2>{t('live.disc')}</h2>
          <DiscView
            sky={sky}
            label={t('eclipse.sky.discLabel')
              .replace('{time}', formatTime(now, zone, true))
              .replace('{obscuration}', formatObscuration(sky.obscuration, language))}
            zenith={t('eclipse.sky.zenith')}
            track={track}
            trackProgress={state.progress}
          />
        </section>
      )}

      <section class="card live-safety" role="note">
        <h2>{t('live.safety.title')}</h2>
        <p class="setting-hint">{t(safetyKey)}</p>
      </section>

      <Toggle
        label={t('live.sound')}
        hint={t('live.soundHint')}
        checked={settings.eclipseSound}
        onChange={(checked) => {
          settingsStore.update({ eclipseSound: checked });
          // The tap is the user gesture that lets the browser start audio; the beep confirms it works.
          if (checked) void beeper.unlock().then((ok) => ok && beeper.play('warning'));
        }}
      />
      {wakeLock !== 'active' && <p class="live-note">{t(`live.wake.${wakeLock}`)}</p>}
    </section>
  );
}
