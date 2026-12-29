import { lazy, Suspense } from 'preact/compat';
import { useMemo } from 'preact/hooks';

import { useNow } from '../app/clock';
import { useMagneticDeclination } from '../app/declination';
import { goBackTo, navigate } from '../app/nav';
import { useSettings } from '../app/settings';
import type { Location } from '../app/types';
import { icons } from '../components/Icons';
import { MagneticNotice } from '../components/MagneticNotice';
import { Cell, Value } from '../components/Value';
import {
  type Contact,
  CONTACT_ORDER,
  type ContactType,
  type EclipseCircumstances,
  type EclipseState,
  eclipseStateAt,
  visibleMaximum,
} from '../eclipse';
import { type LocalDate, localDateOf } from '../engine';
import {
  azimuthFor,
  compassLabel,
  EM_DASH,
  formatAzimuth,
  formatCountdown,
  formatDayOffset,
  formatPlaceTitle,
  formatSignedDegrees,
  formatTime,
} from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { findEntry, getCatalog } from './catalog';
import { formatContactDelta, formatDuration, formatEclipseDate, formatMagnitude, formatObscuration } from './format';
import { beeper } from './live/beeper';

const SkySection = lazy(() => import('./sky/SkySection'));

/** Uncertainty (seconds) above which the times are flagged as indicative. */
const INDICATIVE_SECONDS = 30;
const MINUTE_MS = 60_000;

const NAME_KEYS: Record<string, TranslationKey> = {
  total: 'eclipse.type.total',
  annular: 'eclipse.type.annular',
  hybrid: 'eclipse.type.hybrid',
  partial: 'eclipse.type.partial',
};

/** Label of a contact; C2 and C3 are named after what the place sees. */
function contactName(type: ContactType, kind: EclipseCircumstances['kind']): TranslationKey {
  if (type === 'c2') return kind === 'annular' ? 'eclipse.c2.annular' : 'eclipse.c2.total';
  if (type === 'c3') return kind === 'annular' ? 'eclipse.c3.annular' : 'eclipse.c3.total';
  return `eclipse.${type}` as TranslationKey;
}

/** "1:03:12" or "4:51" for a duration in seconds, as a value (the sub line spells it out). */
function clockDuration(seconds: number): string {
  return formatCountdown(Math.round(seconds) * 1000).replace(/^0:/, '');
}

function ContactRow(props: {
  type: ContactType;
  contact: Contact;
  circumstances: EclipseCircumstances;
  now: number;
  next: boolean;
  declination?: number;
  magnetic: boolean;
  date: LocalDate;
  zone: string;
}) {
  const t = useT();
  const language = useLanguage();
  const { contact, circumstances, now } = props;
  const { zone } = props;
  const azimuth = azimuthFor(contact.sun.azimuth, props.magnetic ? props.declination : 0);
  const offset = formatDayOffset(contact.time, props.date, zone, t);
  const past = contact.time < now;
  const clamped = contact.clamped;
  return (
    <li class={`contact${past ? ' contact-past' : ''}${props.next ? ' contact-next' : ''}`}>
      <span class="contact-tag" aria-hidden="true">
        {props.type === 'max' ? 'MAX' : props.type.toUpperCase()}
      </span>
      <div class="contact-main">
        <div class="contact-name">
          {t(contactName(props.type, circumstances.kind))}
          {!contact.sunUp && <span class="tag tag-warn">{t('eclipse.contactBelow')}</span>}
        </div>
        <div class="contact-sub">
          <span>
            {t('eclipse.altitude')} {formatSignedDegrees(contact.sun.apparentElevation)}
          </span>
          <span>
            {t('eclipse.azimuth')} {formatAzimuth(azimuth)} {compassLabel(azimuth, language)}
          </span>
        </div>
        <div class="contact-rel">
          {clamped ? t('eclipse.contactUnknown') : formatContactDelta(contact.time - now, t)}
        </div>
      </div>
      <div class="contact-time">
        <span class="contact-clock">{clamped ? EM_DASH : formatTime(contact.time, zone, true)}</span>
        {offset && !clamped && <span class="time-offset">{offset}</span>}
      </div>
    </li>
  );
}

/** Live card while the eclipse is in progress at the place: current obscuration, phase and next contact. */
function InProgress(props: { state: EclipseState; circumstances: EclipseCircumstances; now: number }) {
  const t = useT();
  const language = useLanguage();
  const { state, circumstances } = props;
  const phase =
    state.phase === 'central'
      ? t(circumstances.kind === 'annular' ? 'eclipse.phase.annular' : 'eclipse.phase.total')
      : t('eclipse.phase.partial');
  const next = state.next;
  return (
    <section class="card eclipse-progress" aria-live="off">
      <h2>{t(state.sunUp ? 'eclipse.inProgress' : 'eclipse.sunDown')}</h2>
      {state.sunUp && (
        <div class="progress-numbers">
          <div>
            <div class="cell-label">{t('eclipse.phase')}</div>
            <div class="phase-name">{phase}</div>
          </div>
          <div>
            <div class="cell-label">{t('eclipse.obscuration')}</div>
            <Value value={formatObscuration(state.obscuration, language)} />
          </div>
          <div>
            <div class="cell-label">{t('eclipse.magnitude')}</div>
            <Value value={formatMagnitude(state.magnitude, language)} />
          </div>
        </div>
      )}
      <div
        class="progress-bar"
        role="progressbar"
        aria-label={t('eclipse.progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(state.progress * 100)}
      >
        <span style={{ width: `${state.progress * 100}%` }} />
      </div>
      {next && (
        <p class="muted">
          {t(contactName(next.type, circumstances.kind))} · {formatContactDelta(next.time - props.now, t)}
        </p>
      )}
    </section>
  );
}

/** Whether the "Eclipse in progress" screen is worth offering: the eclipse is today (at the place) and not over. */
export function liveAvailable(circumstances: EclipseCircumstances, now: number, zone: string): boolean {
  const { c1, c4 } = circumstances;
  if (!circumstances.visible || !c1 || !c4 || now > c4.time + 10 * MINUTE_MS) return false;
  const today = localDateOf(now, zone);
  return [c1.time, c4.time].some((time) => {
    const date = localDateOf(time, zone);
    return date.year === today.year && date.month === today.month && date.day === today.day;
  });
}

/** Detail of one eclipse for the shared place: seen kind, contacts, durations, magnitude and live support. */
export function EclipseDetail(props: { id: string; location: Location; point?: boolean; wide?: boolean }) {
  const t = useT();
  const language = useLanguage();
  const settings = useSettings();
  const { location } = props;
  const now = useNow(1000);
  const catalog = getCatalog();
  const entry = findEntry(catalog, props.id);
  const circumstances = useMemo(
    () => (entry ? catalog.circumstances(entry.index, location) : null),
    [entry, location.latitude, location.longitude, location.elevation],
  );
  // The declination of the eclipse day, not of today. Without a maximum nothing is seen here and no direction shown.
  const greatest = circumstances?.max?.time;
  const magneticNorth = useMagneticDeclination(
    location,
    greatest === undefined ? 'true' : settings.north,
    greatest ?? now,
  );
  const declination = magneticNorth.degrees;

  const back = (
    <button class="icon-btn detail-back" aria-label={t('nav.back')} onClick={() => goBackTo('#eclipses')}>
      {icons.prev}
    </button>
  );
  if (!entry || !circumstances) {
    return (
      <section class="detail">
        <header class="detail-head">
          {back}
          <div class="detail-title">
            <h1 class="title">{t('eclipse.notFound')}</h1>
          </div>
        </header>
      </section>
    );
  }

  const { record } = entry;
  const zone = location.timezone;
  const magnetic = settings.north === 'magnetic' && declination !== undefined;
  const date = circumstances.max ? localDateOf(circumstances.max.time, zone) : record;
  const state = eclipseStateAt(circumstances, now);
  const { kind, visible } = circumstances;
  const seen = visibleMaximum(circumstances);
  const central = seen.kind === 'total' || seen.kind === 'annular';
  const variant = kind === 'annular' ? 'annular' : 'total';
  // What the Sun below the horizon takes away from this place.
  const notes: string[] = [];
  if (visible && !central && seen.kind !== kind) notes.push(t(`eclipse.hidden.${variant}`));
  if (central && visible && !circumstances.c3.sunUp) notes.push(t(`eclipse.sets.${variant}`));
  if (central && visible && !circumstances.c2.sunUp) notes.push(t(`eclipse.rises.${variant}`));
  if (seen.at) {
    notes.push(t('eclipse.maxBelow').replace('{value}', formatObscuration(circumstances.obscuration, language)));
  }
  const atSub = seen.at && t(seen.at === 'sunset' ? 'eclipse.atSunsetSub' : 'eclipse.atSunriseSub');
  const inProgress = visible && (state.phase === 'partial' || state.phase === 'central');
  const uncertain = circumstances.uncertaintySeconds > INDICATIVE_SECONDS;
  const seconds = Math.round(circumstances.uncertaintySeconds);

  return (
    <section class="detail eclipse-detail">
      <header class="detail-head">
        {back}
        <div class="detail-title">
          <h1 class="title">{t(NAME_KEYS[entry.category])}</h1>
          <p class="subtitle">
            {formatEclipseDate(date, language)} · {formatPlaceTitle(location, language, t)}
          </p>
        </div>
      </header>

      {entry.category === 'hybrid' && <p class="muted eclipse-hybrid-note">{t('eclipse.hybridNote')}</p>}

      <MagneticNotice show={magneticNorth.fallback} />

      {uncertain && (
        <p class="badge-indicative" role="note">
          {t('eclipse.indicative').replace('{n}', String(seconds))}
        </p>
      )}

      <div class="cells">
        <Cell
          span
          label={t('eclipse.seenHere')}
          tone={central && visible ? 'gold' : undefined}
          sub={
            <>
              {t(!visible && kind !== 'none' ? 'eclipse.sunBelow' : (`eclipse.seenSub.${seen.kind}` as TranslationKey))}
              {notes.map((note) => (
                <div key={note}>{note}</div>
              ))}
            </>
          }
        >
          <span class="phase-name">{t(`eclipse.seen.${seen.kind}` as TranslationKey)}</span>
        </Cell>
        {kind !== 'none' && (
          <>
            <Cell label={t('eclipse.partialDuration')} sub={formatDuration(circumstances.partialDuration)}>
              <Value value={clockDuration(circumstances.partialDuration)} long />
            </Cell>
            <Cell
              label={t(kind === 'annular' ? 'eclipse.annularDuration' : 'eclipse.totalDuration')}
              sub={
                central
                  ? formatDuration(circumstances.centralDuration)
                  : t(seen.kind === kind ? 'eclipse.noCentral' : 'eclipse.sunDown')
              }
            >
              <Value value={central ? clockDuration(circumstances.centralDuration) : EM_DASH} long />
            </Cell>
            <Cell label={t('eclipse.magnitude')} sub={atSub || t('eclipse.magnitudeHint')}>
              <Value value={formatMagnitude(seen.magnitude, language)} />
            </Cell>
            <Cell label={t('eclipse.obscuration')} sub={atSub || t('eclipse.obscurationHint')}>
              <Value value={formatObscuration(seen.obscuration, language)} />
            </Cell>
          </>
        )}
      </div>

      <button class="btn btn-secondary eclipse-map-button" onClick={() => navigate(`map/eclipse/${props.id}`)}>
        {icons.map}
        {t('eclipse.showMap')}
      </button>

      {inProgress && <InProgress state={state} circumstances={circumstances} now={now} />}

      {liveAvailable(circumstances, now, zone) && (
        <button
          class="btn btn-primary live-button"
          onClick={() => {
            // Audio starts only from a tap: this one, so the live screen already sounds.
            if (settings.eclipseSound) void beeper.unlock();
            navigate(`eclipses/${props.id}${props.point ? '/point' : ''}/live`);
          }}
        >
          {t('eclipse.openLive')}
        </button>
      )}

      {kind !== 'none' && (
        <Suspense fallback={null}>
          <SkySection
            key={`${location.latitude}|${location.longitude}|${location.elevation}`}
            circumstances={circumstances}
            zone={zone}
            declination={magnetic ? declination : undefined}
          />
        </Suspense>
      )}

      {kind !== 'none' && (
        <section class="card">
          <h2>{t('eclipse.contacts')}</h2>
          <ul class="contacts">
            {CONTACT_ORDER.map((type) => {
              const contact = circumstances[type];
              return (
                contact && (
                  <ContactRow
                    key={type}
                    type={type}
                    contact={contact}
                    circumstances={circumstances}
                    now={now}
                    next={state.next?.type === type}
                    declination={declination}
                    magnetic={magnetic}
                    date={date}
                    zone={zone}
                  />
                )
              );
            })}
          </ul>
          <p class="setting-hint">
            {t('eclipse.contactsNote')
              .replace('{zone}', zone)
              .replace('{north}', t(magnetic ? 'north.magnetic' : 'north.true'))}
          </p>
          {!uncertain && <p class="setting-hint">{t('eclipse.accuracy').replace('{n}', String(seconds))}</p>}
        </section>
      )}

      <section class="card eclipse-safety" aria-labelledby="eclipse-safety-title">
        <h2 id="eclipse-safety-title">{t('eclipse.safetyTitle')}</h2>
        <p class="setting-hint">{t('eclipse.safety')}</p>
        {visible && seen.kind === 'total' && <p class="setting-hint">{t('eclipse.safetyTotal')}</p>}
        {visible && seen.kind === 'annular' && <p class="setting-hint">{t('eclipse.safetyAnnular')}</p>}
      </section>
    </section>
  );
}
