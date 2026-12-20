import './wheel.css';

import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';

import type { WheelDetailProps } from '../app/types';
import { Section } from '../components/Controls';
import { icons } from '../components/Icons';
import { MagneticNotice } from '../components/MagneticNotice';
import { dayOffset } from '../engine';
import { formatPlaceTitle } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { type BandInfo, dayDetails, type Segment, type Timeline } from './dayDetails';
import { SolarWheel } from './SolarWheel';
import {
  compassLabel,
  displayAzimuth,
  formatChange,
  formatClock,
  formatDayOffset,
  formatDuration,
  formatElevation,
  formatLimit,
  formatSpan,
} from './values';

/** Colour of the swatch of each band, from the classes of the wheel legend. */
const SWATCH: Record<string, string> = {
  night: 'wheel-fill-night',
  astronomicalTwilight: 'wheel-fill-astronomical',
  nauticalTwilight: 'wheel-fill-nautical',
  blueHour: 'wheel-stroke-blue',
  goldenHour: 'wheel-stroke-golden',
  day: 'wheel-fill-day',
  astronomical: 'wheel-fill-astronomical',
  nautical: 'wheel-fill-nautical',
  civil: 'wheel-fill-civil',
};

/** Bands listed by the twilights card (the night and the day are in the timeline). */
const TWILIGHTS = ['astronomical', 'nautical', 'civil'];

/**
 * Row of a card: caption (with a muted line under it), value, a muted note under the value and, when given, muted
 * lines across the whole row under both.
 */
export function Row(props: {
  label: string;
  hint?: string;
  swatch?: string;
  note?: string;
  below?: ComponentChildren;
  children?: ComponentChildren;
}) {
  return (
    <div class="wd-row">
      <dt class="wd-label">
        {props.swatch && <span class={`wheel-swatch ${props.swatch}`} aria-hidden="true" />}
        <span>
          {props.label}
          {props.hint && <span class="wd-hint">{props.hint}</span>}
        </span>
      </dt>
      <dd class="wd-value">
        {props.children}
        {props.note && <span class="wd-hint">{props.note}</span>}
      </dd>
      {props.below && <div class="wd-below">{props.below}</div>}
    </div>
  );
}

/** A time with an optional "+1 d" suffix in the unit style. */
function Time(props: { value: string; offset: number }) {
  const suffix = formatDayOffset(props.offset);
  return (
    <span class="wheel-time">
      <span class="wheel-mono">{props.value}</span>
      {suffix && <span class="wheel-unit">{suffix}</span>}
    </span>
  );
}

/**
 * Detail screen of the Solar Wheel: the statistics and phases of one day (they do not depend on the time of day, see
 * the Today screen for those): the wheel with the day length in its centre, then cards about the Sun, the light through
 * the day and the twilights. Beside each other in wide containers, stacked in narrow ones.
 */
export function WheelDetail(props: WheelDetailProps) {
  const t = useT();
  const language = useLanguage();
  const { location, date, options, magneticDeclination } = props;
  const zone = location.timezone;
  const details = useMemo(
    () => dayDetails(location, date, options.elevationCorrection),
    [location, date, options.elevationCorrection],
  );
  const { daily } = details;
  const dateText = new Intl.DateTimeFormat(t('wheel.locale'), {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(Date.UTC(date.year, date.month - 1, date.day, 12));
  const time = (ms: number) => <Time value={formatClock(ms, zone, true)} offset={dayOffset(ms, date, zone)} />;
  const sentence = (key: TranslationKey, values: Record<string, string>) =>
    Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));
  const degrees = (azimuth: number | null) => {
    if (azimuth === null) return undefined;
    const shown = displayAzimuth(azimuth, options.north, magneticDeclination);
    return `${t('wheel.azimuth')} ${Math.round(shown) % 360}° ${compassLabel(shown, t('wheel.compass'))}`;
  };
  const label = (partition: 'light' | 'twilight', band: string) =>
    t((partition === 'light' ? `wheel.phase.${band}` : `wheel.twilight.${band}`) as TranslationKey);
  const limits = (band: BandInfo) => {
    if (band.lower === null) return sentence('wheel.below', { value: formatLimit(band.upper) });
    if (band.upper === null) return sentence('wheel.above', { value: formatLimit(band.lower) });
    return `${formatLimit(band.lower)} … ${formatLimit(band.upper)}`;
  };
  const missing = (band: BandInfo) =>
    sentence(band.missing.kind === 'below' ? 'wheel.neverBelow' : 'wheel.neverAbove', {
      value: formatLimit(band.missing.value),
    });
  const span = (segment: Segment) => formatSpan((segment.end - segment.start) / 1000);
  /** When a stretch happens: its times, or "until"/"from" when it goes on across the edge of the solar day. */
  const whenText = (segment: Segment) => {
    if (segment.fromEdge && segment.toEdge) return t('wheel.allDay');
    if (segment.fromEdge)
      return (
        <>
          {t('wheel.until')} {time(segment.end)}
        </>
      );
    if (segment.toEdge)
      return (
        <>
          {t('wheel.from')} {time(segment.start)}
        </>
      );
    return (
      <>
        {time(segment.start)} – {time(segment.end)}
      </>
    );
  };
  const when = (segment: Segment) => <span class="wd-when">{whenText(segment)}</span>;
  const pole =
    details.kind === 'normal'
      ? undefined
      : sentence(details.kind === 'polarNight' ? 'wheel.note.polarNight' : 'wheel.note.polarDay', {
          elevation: `${formatElevation(details.kind === 'polarDay' ? daily.midnightElevation : daily.noonElevation)}°`,
          time: formatClock(details.kind === 'polarDay' ? daily.solarMidnight : daily.solarNoon, zone, true),
        });

  const rowsOf = (partition: 'light' | 'twilight', source: Timeline) =>
    source.segments.map((segment, i) => {
      const band = source.bands.find((b) => b.band === segment.band);
      return (
        <Row key={i} label={label(partition, segment.band)} hint={limits(band)} swatch={SWATCH[segment.band]}>
          {when(segment)}
          {!segment.fromEdge && !segment.toEdge && <span class="wd-hint">{span(segment)}</span>}
        </Row>
      );
    });
  const absentRows = (partition: 'light' | 'twilight', source: Timeline) =>
    source.bands
      .filter((band) => band.missing)
      .map((band) => (
        <Row key={band.band} label={label(partition, band.band)} hint={limits(band)} swatch={SWATCH[band.band]}>
          <span class="wd-hint">{missing(band)}</span>
        </Row>
      ));
  const compass = t('wheel.compass').split(' ');

  return (
    <div class="detail wheel-detail">
      <header class="detail-head">
        <button class="icon-btn detail-back" aria-label={t('wheel.back')} onClick={props.onBack}>
          {icons.prev}
        </button>
        <div class="detail-title">
          <h1 class="title">{t('wheel.title')}</h1>
          <p class="subtitle">
            {formatPlaceTitle(location, language, t)} · {dateText}
          </p>
        </div>
      </header>

      <MagneticNotice show={!!props.magneticFallback} />

      <div class="wheel-body">
        <div class="card wheel-card">
          <SolarWheel
            location={location}
            date={date}
            options={options}
            centre={{ value: formatDuration(daily.dayLengthSeconds), caption: t('wheel.dayLength') }}
          />
        </div>

        <div class="wheel-stats">
          <Section title={t('wheel.dayCard')}>
            {pole && <p class="wd-note">{pole}</p>}
            <dl class="wd-list">
              <Row label={t('wheel.sunrise')} note={degrees(details.sunriseAzimuth) ?? t('sun.noSunrise')}>
                {daily.events.sunrise.kind === 'time' ? time(daily.events.sunrise.time) : '—'}
              </Row>
              <Row
                label={t('wheel.noon')}
                note={sentence('wheel.maxElevation', { value: `${formatElevation(daily.noonElevation)}°` })}
              >
                {time(daily.solarNoon)}
              </Row>
              <Row label={t('wheel.sunset')} note={degrees(details.sunsetAzimuth) ?? t('sun.noSunset')}>
                {daily.events.sunset.kind === 'time' ? time(daily.events.sunset.time) : '—'}
              </Row>
              <Row
                label={t('wheel.midnight')}
                note={sentence('wheel.minElevation', { value: `${formatElevation(daily.midnightElevation)}°` })}
              >
                {time(daily.solarMidnight)}
              </Row>
              <Row label={t('wheel.dayLength')}>
                <span class="wheel-mono">{formatDuration(daily.dayLengthSeconds)}</span>
              </Row>
              {details.kind === 'normal' && (
                <Row
                  label={t('wheel.dayChange')}
                  note={
                    Math.abs(details.dayChangeSeconds) < 1
                      ? undefined
                      : t(details.dayChangeSeconds > 0 ? 'wheel.longer' : 'wheel.shorter')
                  }
                >
                  <span class="wheel-mono">{formatChange(details.dayChangeSeconds)}</span>
                </Row>
              )}
              <Row label={t('wheel.nightLength')}>
                <span class="wheel-mono">{formatDuration(details.nightSeconds)}</span>
              </Row>
            </dl>
          </Section>

          <Section title={t('wheel.timeline')}>
            <dl class="wd-list">
              {rowsOf('light', details.light)}
              {absentRows('light', details.light)}
            </dl>
          </Section>

          <Section title={t('wheel.twilight')}>
            <dl class="wd-list">
              {details.twilight.bands
                .filter((band) => TWILIGHTS.includes(band.band))
                .map((band) => (
                  <Row
                    key={band.band}
                    label={label('twilight', band.band)}
                    hint={limits(band)}
                    swatch={SWATCH[band.band]}
                    below={
                      !band.missing &&
                      details.twilight.segments
                        .filter((segment) => segment.band === band.band)
                        .map((segment, i) => (
                          <span class="wd-hint" key={i}>
                            {segment.part === 'whole'
                              ? ''
                              : `${t(segment.part === 'morning' ? 'wheel.morning' : 'wheel.evening')} `}
                            {when(segment)}
                            {!segment.fromEdge && !segment.toEdge && ` · ${span(segment)}`}
                          </span>
                        ))
                    }
                  >
                    {band.missing ? (
                      <span class="wd-hint">{missing(band)}</span>
                    ) : (
                      <span class="wheel-mono">{formatSpan(band.seconds)}</span>
                    )}
                  </Row>
                ))}
            </dl>
          </Section>
        </div>
      </div>

      {options.north === 'magnetic' && magneticDeclination !== undefined && (
        <p class="wheel-footnote">
          {sentence('wheel.declination', {
            value: `${magneticDeclination >= 0 ? '+' : '−'}${Math.abs(magneticDeclination).toFixed(1)}° ${magneticDeclination >= 0 ? compass[4] : compass[12]}`,
          })}
        </p>
      )}
    </div>
  );
}
