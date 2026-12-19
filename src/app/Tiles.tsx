import { useMemo } from 'preact/hooks';

import { Cell, TimeValue, Value } from '../components/Value';
import type { LocalDate } from '../engine';
import {
  apparentSolarTime,
  type DailyEvents,
  type EventResult,
  lightPhaseForElevation,
  lightState,
  localDateOf,
  type MagicLightWindow,
} from '../engine';
import {
  azimuthFor,
  compassLabel,
  EM_DASH,
  formatAzimuth,
  formatClock,
  formatCountdown,
  formatDateLabel,
  formatDayOffset,
  formatRelative,
  formatSignedDegrees,
  formatTime,
} from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { useInstant } from './clock';
import {
  absenceOf,
  eventsFor,
  lightLeftAt,
  lightLeftExpiry,
  type MagicLight,
  magicLightOf,
  searchCache,
  sunAt,
} from './today';
import type { Location, Settings } from './types';
import { useDerived } from './useDerived';

/** What the tiles need to know: the place, the shown date, the settings and the magnetic declination. */
export interface View {
  location: Location;
  date: LocalDate;
  settings: Settings;
  declination?: number;
  /** The instant shown while exploring a day and time (nothing ticks); undefined follows the live clock. */
  frozen?: number;
}

const dateKey = (date: LocalDate) => `${date.year}-${date.month}-${date.day}`;

/** Key of everything that invalidates the derived solar values (but not time). */
function viewKey(view: View): string {
  const { location, date, settings } = view;
  const { latitude, longitude, elevation, timezone } = location;
  return [latitude, longitude, elevation, timezone, dateKey(date), settings.elevationCorrection].join('|');
}

const PHASE_KEYS: Record<string, TranslationKey> = {
  day: 'phase.day',
  goldenHour: 'phase.golden',
  blueHour: 'phase.blue',
  nauticalTwilight: 'phase.nautical',
  astronomicalTwilight: 'phase.astronomical',
  night: 'phase.night',
};

/** True when a word is too long for the phase cell at the regular size (it would be broken mid-word). */
const longWord = (text: string) => text.split(' ').some((word) => word.length > 10);

/**
 * Current row: elevation, azimuth and light phase at the (virtual) instant `now`. The phase is derived from the
 * geometric elevation, as the engine defines it; the elevation shown is the apparent one (with refraction).
 */
export function CurrentCells(props: { view: View; now: number }) {
  const { view, now } = props;
  const t = useT();
  const language = useLanguage();
  const { location, settings } = view;
  const options = { elevationCorrection: settings.elevationCorrection };
  const sun = sunAt(location, now);
  const phase = lightPhaseForElevation(sun.geometric);
  const next = useDerived(
    viewKey(view),
    now,
    () => lightState(location, location.timezone, now, { ...options, cache: searchCache }).next,
    (value) => value?.time ?? now + 3_600_000,
  );
  const magnetic = settings.north === 'magnetic' && view.declination !== undefined;
  const azimuth = azimuthFor(sun.azimuth, magnetic ? view.declination : 0);
  const phaseName = t(PHASE_KEYS[phase]);
  const tone = phase === 'goldenHour' ? 'gold' : phase === 'blueHour' ? 'blue' : undefined;
  const ends = next
    ? t('phase.ends').replace(
        '{time}',
        `${formatTime(next.time, location.timezone)} ${formatDayOffset(next.time, view.date, location.timezone, t)}`.trim(),
      )
    : t('phase.noChange');

  return (
    <div class="cells cells-current">
      <Cell
        label={t('current.elevation')}
        sub={sun.elevation >= 0 ? t('current.aboveHorizon') : t('current.belowHorizon')}
      >
        <Value value={formatSignedDegrees(sun.elevation)} />
      </Cell>
      <Cell
        label={t('current.azimuth')}
        sub={`${compassLabel(azimuth, language)} · ${t(magnetic ? 'north.magnetic' : 'north.true')}`}
      >
        <Value value={formatAzimuth(azimuth)} />
      </Cell>
      <Cell label={t('current.phase')} sub={ends} tone={tone}>
        <span class={longWord(phaseName) ? 'phase-name phase-name-long' : 'phase-name'}>{phaseName}</span>
      </Cell>
    </div>
  );
}

/** One sunrise or sunset cell: time (with "+1 d" when it falls on another day), azimuth and compass at that moment. */
function SunEventCell(props: { view: View; label: string; absent: string; result: EventResult }) {
  const { view, result } = props;
  const t = useT();
  const language = useLanguage();
  if (result.kind !== 'time') {
    return (
      <Cell label={props.label} sub={props.absent}>
        <Value value={EM_DASH} />
      </Cell>
    );
  }
  const zone = view.location.timezone;
  const magnetic = view.settings.north === 'magnetic' && view.declination !== undefined;
  const azimuth = azimuthFor(sunAt(view.location, result.time).azimuth, magnetic ? view.declination : 0);
  return (
    <Cell label={props.label} sub={`${formatAzimuth(azimuth)} ${compassLabel(azimuth, language)}`}>
      <TimeValue time={formatTime(result.time, zone)} offset={formatDayOffset(result.time, view.date, zone, t)} />
    </Cell>
  );
}

/** Sunrise and sunset; a single explanatory cell when the Sun neither rises nor sets on the date. */
export function SunCells(props: { view: View; children?: unknown }) {
  const { view } = props;
  const t = useT();
  const key = viewKey(view);
  const day: DailyEvents = useMemo(
    () => eventsFor(view.location, view.date, { elevationCorrection: view.settings.elevationCorrection }),
    [key],
  );
  const { sunrise, sunset } = day.events;
  const absence = absenceOf(sunrise, sunset);
  if (absence) {
    const extreme = absence === 'polarNight' ? day.noonElevation : day.midnightElevation;
    const time = absence === 'polarNight' ? day.solarNoon : day.solarMidnight;
    const text = t(absence === 'polarNight' ? 'sun.polarNight' : 'sun.midnightSun')
      .replace('{elevation}', formatSignedDegrees(extreme))
      .replace('{time}', formatTime(time, view.location.timezone));
    return (
      <Cell label={t('sun.sunriseSunset')} span sub={text}>
        <Value value={EM_DASH} />
      </Cell>
    );
  }
  return (
    <>
      <SunEventCell view={view} label={t('sun.sunrise')} absent={t('sun.noSunrise')} result={sunrise} />
      <SunEventCell view={view} label={t('sun.sunset')} absent={t('sun.noSunset')} result={sunset} />
    </>
  );
}

/** Apparent solar time, live every second (or at the explored instant). */
export function SolarTimeCell(props: { view: View }) {
  const t = useT();
  const { location } = props.view;
  const now = useInstant(props.view.frozen, 1000);
  return (
    <Cell label={t('solar.title')} sub={t('solar.apparent')}>
      <Value value={formatClock(apparentSolarTime(now, location.longitude).secondsOfDay)} long />
    </Cell>
  );
}

/**
 * Light left: live countdown to the next civil dusk while the Sun is above -6 degrees, to the next civil dawn
 * otherwise. The target is searched once and kept until it passes; only the subtraction runs every second. Polar
 * and white-night situations are explained in one cell instead of a meaningless countdown.
 */
export function LightLeftCell(props: { view: View }) {
  const t = useT();
  const language = useLanguage();
  const { view } = props;
  const { location, date, settings } = view;
  const now = useInstant(view.frozen, 1000);
  const options = { elevationCorrection: settings.elevationCorrection };
  const value = useDerived(
    viewKey(view),
    now,
    () => lightLeftAt(location, now, options),
    (result) => lightLeftExpiry(result, now),
  );
  const zone = location.timezone;

  if (value.kind === 'dusk' || value.kind === 'dawn') {
    const time = `${formatTime(value.target, zone)} ${formatDayOffset(value.target, date, zone, t)}`.trim();
    return (
      <Cell
        label={t(value.kind === 'dusk' ? 'light.left' : 'light.untilDawn')}
        sub={t(value.kind === 'dusk' ? 'light.toDusk' : 'light.toDawn').replace('{time}', time)}
      >
        <Value value={formatCountdown(value.target - now)} long />
      </Cell>
    );
  }
  const dateText = value.until === null ? null : formatDateLabel(localDateOf(value.until, zone), language);
  const key: TranslationKey =
    value.kind === 'whiteNight'
      ? 'light.whiteNight'
      : value.kind === 'midnightSun'
        ? dateText
          ? 'light.midnightSunUntil'
          : 'light.midnightSun'
        : dateText
          ? 'light.polarNightUntil'
          : 'light.polarNight';
  return (
    <Cell label={t('light.left')} span sub={t(key).replace('{date}', dateText ?? '')}>
      <Value value={EM_DASH} />
    </Cell>
  );
}

/** Relative, "Now" or "Ended" status of a magic-light window. */
function windowStatus(start: number, end: number, now: number, t: (key: TranslationKey) => string) {
  if (now >= end) return { active: false, text: t('magic.ended') };
  if (now >= start) return { active: true, text: t('magic.now') };
  return { active: false, text: formatRelative(start - now, t) };
}

/** One magic-light window: kind, time range and where it stands relative to `now`. */
function MagicRow(props: { window: MagicLightWindow; now: number; date: LocalDate; timeZone: string }) {
  const t = useT();
  const { timeZone, date } = props;
  const { kind, period, start, end } = props.window;
  const status = windowStatus(start, end, props.now, t);
  const offset = formatDayOffset(end, date, timeZone, t);
  return (
    <li class="magic-row">
      <span class={`dot dot-${kind}`} aria-hidden="true" />
      <span class="magic-name">
        {t(kind === 'golden' ? 'magic.golden' : 'magic.blue')}
        <span class="magic-period">{t(period === 'morning' ? 'magic.morning' : 'magic.evening')}</span>
      </span>
      <span class="magic-range">
        {formatTime(start, timeZone)} – {formatTime(end, timeZone)}
        {offset && <span class="time-offset"> {offset}</span>}
      </span>
      <span class={status.active ? 'magic-status magic-now' : 'magic-status'}>{status.text}</span>
    </li>
  );
}

/** Explanation shown instead of the magic-light windows when the Sun stays up or down all day (with the return date). */
function MagicAbsence(props: { kind: 'midnightSun' | 'polarNight'; until: number | null; timeZone: string }) {
  const t = useT();
  const language = useLanguage();
  const date = props.until === null ? null : formatDateLabel(localDateOf(props.until, props.timeZone), language);
  const key: TranslationKey = date ? `magic.${props.kind}Until` : `magic.${props.kind}`;
  return <p class="muted magic-empty">{t(key).replace('{date}', date ?? '')}</p>;
}

/** Every magic-light window of the shown date, in chronological order. */
export function MagicCard(props: { view: View }) {
  const t = useT();
  const { view } = props;
  const { location, date, settings } = view;
  const now = useInstant(view.frozen, 15_000);
  const key = viewKey(view);
  const magic: MagicLight = useMemo(
    () => magicLightOf(location, date, { elevationCorrection: settings.elevationCorrection }),
    [key],
  );
  return (
    <Cell label={t('magic.title')} span>
      {magic.kind === 'windows' ? (
        <ul class="magic-list">
          {magic.windows.map((w) => (
            <MagicRow key={w.start} window={w} now={now} date={date} timeZone={location.timezone} />
          ))}
        </ul>
      ) : (
        <MagicAbsence {...magic} timeZone={location.timezone} />
      )}
    </Cell>
  );
}
