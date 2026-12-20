import { lazy, Suspense } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

import { Segmented } from '../components/Controls';
import { icons } from '../components/Icons';
import { MagneticNotice } from '../components/MagneticNotice';
import { addDays, type LocalDate, localDateOf } from '../engine';
import { formatDateLabel, formatPlaceLine } from '../format';
import { useLanguage, useT } from '../i18n';
import { SolarWheel } from '../wheel/SolarWheel';
import { useInstant } from './clock';
import { useMagneticDeclination } from './declination';
import { useLocationState } from './location';
import { type DetailId, goBack, navigate } from './nav';
import { useOfflineReady } from './offline';
import { useSettings } from './settings';
import { CurrentCells, LightLeftCell, MagicCard, SolarTimeCell, SunCells, type View } from './Tiles';
import { type Exploration, explorationInstant, sameDate, secondOfDayOf } from './today';
import type { Location, WheelOptions } from './types';
import { Welcome } from './Welcome';

const WheelDetail = lazy(() => import('../wheel/WheelDetail').then((module) => ({ default: module.WheelDetail })));
const YearView = lazy(() => import('./YearView'));
const EclipseTile = lazy(() => import('../eclipses/EclipseTile'));

/** Dates the engine supports. */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2200;

const pad = (value: number, width: number) => String(value).padStart(width, '0');

/** `YYYY-MM-DD`, the value format of a date input. */
const toIso = (date: LocalDate) => `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;

/** The supported date written as `YYYY-MM-DD`, or null. */
function parseIso(value: string): LocalDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return date.year >= MIN_YEAR && date.year <= MAX_YEAR ? date : null;
}

/** Opens the native picker where the browser can (desktop Chromium, Firefox, recent Safari); elsewhere the tap does. */
function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker?.();
  } catch {
    // Not allowed right now (for instance inside an iframe): the browser default applies.
  }
}

/** Today screen (and its detail screens): the place gate, then the dashboard for the shown date. */
export function TodayTab(props: { detail?: DetailId }) {
  const { location, gps } = useLocationState();
  if (!location) return <Welcome status={gps} />;
  return <TodayContent location={location} detail={props.detail} />;
}

/**
 * The native time input. It is left uncontrolled while it has the focus (typing, or the native picker open), so the
 * ticking clock cannot overwrite what the user is entering; on blur it shows `value` again (the live time, or the
 * explored one if the entry was valid).
 */
function TimeInput(props: { value: string; label: string; onInput: (event: Event) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const sync = () => {
    if (ref.current.value !== props.value) ref.current.value = props.value;
  };
  useEffect(() => {
    if (document.activeElement !== ref.current) sync();
  });
  return (
    <input
      ref={ref}
      type="time"
      aria-label={props.label}
      defaultValue={props.value}
      onInput={props.onInput}
      onBlur={sync}
    />
  );
}

function TodayContent(props: { location: Location; detail?: DetailId }) {
  const t = useT();
  const language = useLanguage();
  const settings = useSettings();
  const offlineReady = useOfflineReady();
  const { location } = props;
  const zone = location.timezone;
  // null follows the clock (the date rolls over at midnight by itself); otherwise a day and time being explored.
  const [exploration, setExploration] = useState<Exploration | null>(null);
  const frozen = exploration ? explorationInstant(exploration, zone) : undefined;
  // The wheel centre counts down to the next light change by the second; otherwise a slow tick is enough.
  const vnow = useInstant(frozen, settings.hub === 'transition' ? 1000 : 10_000);
  const today = localDateOf(Date.now(), zone);
  const shown = exploration?.date ?? today;
  const date = useMemo(() => shown, [shown.year, shown.month, shown.day]);
  const magnetic = useMagneticDeclination(location, settings.north, vnow);
  const declination = magnetic.degrees;
  const view: View = useMemo(
    () => ({ location, date, settings, declination, frozen }),
    [location, date, settings, declination, frozen],
  );
  const options: WheelOptions = useMemo(
    () => ({
      showMagicLight: settings.showMagicLight,
      north: settings.north,
      hub: settings.hub,
      elevationCorrection: settings.elevationCorrection,
    }),
    [settings.showMagicLight, settings.north, settings.hub, settings.elevationCorrection],
  );
  // Day and time the controls start from: the exploration, or the live moment when not exploring yet.
  const base = (): Exploration =>
    exploration ?? { date: today, secondOfDay: secondOfDayOf(Date.now(), zone), timeTouched: false };
  // Going back to today with the time never touched is going back to following the clock.
  const explore = (next: Exploration) =>
    setExploration(!next.timeTouched && sameDate(next.date, localDateOf(Date.now(), zone)) ? null : next);
  const goTo = (target: LocalDate) => {
    if (target.year >= MIN_YEAR && target.year <= MAX_YEAR) explore({ ...base(), date: target });
  };
  const move = useCallback((days: number) => goTo(addDays(date, days)), [date, zone, exploration]);
  const setTime = (timeMs: number) =>
    explore({ ...base(), secondOfDay: secondOfDayOf(timeMs, zone), timeTouched: true });
  const leave = () => setExploration(null);

  // The native date input: a cleared or out-of-range value is ignored.
  const pick = (event: Event) => {
    const picked = parseIso((event.currentTarget as HTMLInputElement).value);
    if (picked) goTo(picked);
  };

  // The native time input of the banner (minute resolution); a cleared value is ignored.
  const typeTime = (event: Event) => {
    const match = /^(\d{2}):(\d{2})/.exec((event.currentTarget as HTMLInputElement).value);
    if (match) explore({ ...base(), secondOfDay: Number(match[1]) * 3600 + Number(match[2]) * 60, timeTouched: true });
  };

  // Keyboard: left and right arrows change the day, T goes back to today (not while typing or on a detail screen).
  useEffect(() => {
    if (props.detail) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if ((event.target as Element).closest?.('input, textarea, select, [role="slider"]')) return;
      if (event.key === 'ArrowLeft') move(-1);
      else if (event.key === 'ArrowRight') move(1);
      else if (event.key === 't' || event.key === 'T') leave();
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [props.detail, move]);

  if (props.detail === 'wheel') {
    return (
      <Suspense fallback={<p class="muted">{t('loading')}</p>}>
        <WheelDetail
          location={location}
          date={date}
          options={options}
          magneticDeclination={declination}
          magneticFallback={magnetic.fallback}
          onBack={goBack}
        />
      </Suspense>
    );
  }

  // The time shown by the control: the exploration's, or the live clock (minute resolution, like the input).
  const secondOfDay = exploration ? exploration.secondOfDay : secondOfDayOf(vnow, zone);
  const timeValue = `${pad(Math.floor(secondOfDay / 3600), 2)}:${pad(Math.floor((secondOfDay % 3600) / 60), 2)}`;

  return (
    <div class="today">
      <header class="today-head">
        <div class="today-title">
          <h1 class="title">{t('tab.today')}</h1>
          <p class="subtitle place-detail">{formatPlaceLine(location, language, t)}</p>
          <p class="subtitle">
            <span class={offlineReady ? 'dot dot-ok' : 'dot dot-idle'} aria-hidden="true">
              ●
            </span>{' '}
            {offlineReady ? t('today.offlineReady') : t('today.offlinePreparing')}
          </p>
        </div>
        <div class="view-pick">
          <Segmented<'day' | 'year'>
            label={t('year.view')}
            hideLabel
            value={props.detail === 'year' ? 'year' : 'day'}
            options={[
              { value: 'day', label: t('year.day') },
              { value: 'year', label: t('year.year') },
            ]}
            onChange={(view) => navigate(view === 'year' ? 'today/year' : 'today')}
          />
        </div>
        {/* Day and time in one place, always there: neutral while following the clock, tinted while exploring. */}
        {props.detail !== 'year' && (
          <div class={exploration ? 'when when-exploring' : 'when'} role="group" aria-label={t('today.when')}>
            <span class="when-state" role="status">
              {t('explore.title')}
            </span>
            <div class="when-day">
              <button class="icon-btn" aria-label={t('today.prevDay')} onClick={() => move(-1)}>
                {icons.prev}
              </button>
              <span class="date-pick">
                {icons.calendar}
                <span class="date-label">{formatDateLabel(date, language, date.year !== today.year)}</span>
                <input
                  type="date"
                  aria-label={t('today.pickDate')}
                  min={`${MIN_YEAR}-01-01`}
                  max={`${MAX_YEAR}-12-31`}
                  value={toIso(date)}
                  onClick={(event) => openPicker(event.currentTarget)}
                  onInput={pick}
                />
              </span>
              <button class="icon-btn" aria-label={t('today.nextDay')} onClick={() => move(1)}>
                {icons.next}
              </button>
            </div>
            <label class="time-pick">
              {icons.clock}
              <TimeInput value={timeValue} label={t('explore.time')} onInput={typeTime} />
            </label>
            <button
              class={`btn when-reset ${exploration ? 'btn-primary' : 'btn-secondary'}`}
              disabled={!exploration}
              onClick={leave}
            >
              {icons.reset}
              {t('today.reset')}
            </button>
          </div>
        )}
      </header>

      <MagneticNotice show={magnetic.fallback} />

      {props.detail === 'year' ? (
        <Suspense fallback={<p class="muted">{t('loading')}</p>}>
          <YearView
            location={location}
            initialYear={date.year}
            instant={frozen}
            north={settings.north}
            declination={declination}
          />
        </Suspense>
      ) : (
        <>
          <CurrentCells view={view} now={vnow} />

          <div class="card wheel-card" onClick={() => navigate('today/wheel')}>
            <button class="card-head" aria-label={t('wheel.open')}>
              <span class="cell-label">{t('wheel.card')}</span>
              <span class="chevron">{icons.next}</span>
            </button>
            <p class="muted wheel-hint">{t('wheel.dragHint')}</p>
            <SolarWheel
              location={location}
              date={date}
              now={vnow}
              options={options}
              magneticDeclination={declination}
              onTimeChange={setTime}
            />
          </div>

          <div class="cells">
            <SunCells view={view} />
            <SolarTimeCell view={view} />
            <LightLeftCell view={view} />
            <MagicCard view={view} />
            <EclipseTileSlot location={location} instant={frozen} />
          </div>
        </>
      )}
    </div>
  );
}

/** The eclipse tile and the catalog behind it load once the dashboard has been drawn, never with the first paint. */
function EclipseTileSlot(props: { location: Location; instant?: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setReady(true), 300);
    return () => clearTimeout(id);
  }, []);
  return ready ? (
    <Suspense fallback={null}>
      <EclipseTile location={props.location} instant={props.instant} />
    </Suspense>
  ) : null;
}
