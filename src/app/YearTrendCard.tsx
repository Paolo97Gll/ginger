import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

import { Section } from '../components/Controls';
import type { LocalDate } from '../engine';
import { azimuthFor, compassLabel, formatDateLabel, formatTime } from '../format';
import { type Language, useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { formatDuration } from '../wheel/values';
import { Row } from '../wheel/WheelDetail';
import { sunAt } from './today';
import {
  aroundDegrees,
  dateOfIndex,
  dayIndexOf,
  DEGREE_STEPS,
  eventAzimuths,
  formatMinutes,
  hourDomain,
  hourTicks,
  linePath,
  MINUTE_STEPS,
  monthStarts,
  type TrendDay,
  type YearTrend,
} from './trendSeries';
import type { Location, NorthMode } from './types';

/** The left margin fits the widest tick label ("13:20"), the same for every chart so their months line up. */
export const MARGIN = { left: 40, right: 6, top: 6, bottom: 16 };
export const DEFAULT_WIDTH = 320;
export const HEIGHT = 110;
/** Below this width the month labels are single letters. */
export const NARROW_WIDTH = 400;

interface Axis {
  domain: [number, number];
  ticks: number[];
  format: (value: number) => string;
}

interface Series {
  className: string;
  values: (number | null)[];
}

/** Width of an element, following its size changes. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(Math.round(element.clientWidth) || DEFAULT_WIDTH));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Month labels, abbreviated in the language of the app (one letter when the chart is narrow). */
export function monthLabels(language: Language, narrow: boolean): string[] {
  const formatter = new Intl.DateTimeFormat(language === 'it' ? 'it-IT' : 'en-GB', {
    timeZone: 'UTC',
    month: narrow ? 'narrow' : 'short',
  });
  return Array.from({ length: 12 }, (_, m) => formatter.format(Date.UTC(2001, m, 1)));
}

/**
 * One chart of the year: lines over a hand-drawn SVG (hours on the y axis, months on the x axis) with the marker of
 * a day. Touching or dragging picks a day.
 */
function TrendChart(props: {
  trend: YearTrend;
  series: Series[];
  /** Range, ticks and tick labels of the y axis. */
  axis: Axis;
  width: number;
  label: string;
  marker: number | null;
  onPick: (index: number) => void;
}) {
  const language = useLanguage();
  const { trend, series, width, marker } = props;
  const days = trend.days.length;
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (index: number) => MARGIN.left + (index / (days - 1)) * plotWidth;
  const { domain } = props.axis;
  const y = (value: number) => MARGIN.top + (1 - (value - domain[0]) / (domain[1] - domain[0])) * plotHeight;
  const jumps = useMemo(() => trend.days.map((d) => d.jump), [trend]);
  const labels = useMemo(() => monthLabels(language, width < NARROW_WIDTH), [language, width]);
  const starts = useMemo(() => monthStarts(trend.year), [trend.year]);
  const dragging = useRef(false);

  const pick = (event: PointerEvent) => {
    const rect = (event.currentTarget as Element).getBoundingClientRect();
    const px = ((event.clientX - rect.left) * width) / rect.width;
    const index = Math.round(((px - MARGIN.left) / plotWidth) * (days - 1));
    props.onPick(Math.min(days - 1, Math.max(0, index)));
  };
  const onPointerDown = (event: PointerEvent) => {
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    dragging.current = true;
    pick(event);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (dragging.current) pick(event);
  };
  const onPointerEnd = () => {
    dragging.current = false;
  };

  return (
    <svg
      class="trend-svg"
      viewBox={`0 0 ${width} ${HEIGHT}`}
      height={HEIGHT}
      role="img"
      aria-label={props.label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      {props.axis.ticks.map((hour) => (
        <g key={hour}>
          <line class="trend-grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(hour)} y2={y(hour)} />
          <text class="trend-tick" x={MARGIN.left - 4} y={y(hour)} text-anchor="end" dominant-baseline="central">
            {props.axis.format(hour)}
          </text>
        </g>
      ))}
      {labels.map((label, m) => {
        const end = m === 11 ? days - 1 : starts[m + 1];
        return (
          <text key={m} class="trend-tick" x={(x(starts[m]) + x(end)) / 2} y={HEIGHT - 3} text-anchor="middle">
            {label}
          </text>
        );
      })}
      {series.map((s) => (
        <path key={s.className} class={`trend-line ${s.className}`} d={linePath(s.values, jumps, x, y)} />
      ))}
      {marker !== null && (
        <line class="trend-cursor" x1={x(marker)} x2={x(marker)} y1={MARGIN.top} y2={MARGIN.top + plotHeight} />
      )}
    </svg>
  );
}

/** Time of an event or an em dash with the reason why there is none. */
function eventRow(
  label: string,
  ms: number | null,
  day: TrendDay,
  zone: string,
  t: ReturnType<typeof useT>,
  direction?: string,
) {
  const reason = day.midnightSun ? t('trend.midnightSun') : day.polarNight ? t('trend.polarNight') : t('trend.noEvent');
  return ms === null ? (
    <Row label={label} note={reason}>
      <span class="wheel-mono">{'\u2014'}</span>
    </Row>
  ) : (
    <Row label={label} note={direction}>
      <span class="wheel-mono">{formatTime(ms, zone)}</span>
    </Row>
  );
}

/**
 * Card of the year view with sunrise, sunset and day length through the year. `shown` is the date the page shows;
 * the marker starts there and follows the day picked on the charts (which does not change the page's exploration).
 */
export function YearTrendCard(props: {
  location: Location;
  trend: YearTrend;
  shown: LocalDate;
  north: NorthMode;
  /** Magnetic declination (east positive) when the directions use magnetic north. */
  declination?: number;
}) {
  const t = useT();
  const language = useLanguage();
  const { trend } = props;
  const { year } = trend;
  const zone = props.location.timezone;
  const [ref, width] = useWidth();
  // The day picked on the charts; a year change drops it and the marker goes back to the shown day.
  const [picked, setPicked] = useState<{ year: number; index: number } | null>(null);
  useEffect(() => setPicked(null), [year]);
  const shownIndex = dayIndexOf(props.shown, year);
  const marker = picked && picked.year === year ? picked.index : shownIndex;
  const times = useMemo(
    () => [
      { className: 'wheel-stroke-golden', values: trend.days.map((d) => d.sunrise) },
      { className: 'wheel-stroke-blue', values: trend.days.map((d) => d.sunset) },
    ],
    [trend],
  );
  const lengths = useMemo(
    () => [
      { className: 'wheel-stroke-golden', values: trend.days.map((d) => d.length) },
      { className: 'wheel-stroke-blue', values: trend.days.map((d) => d.night) },
    ],
    [trend],
  );
  const noon = useMemo(() => [{ className: 'trend-noon', values: trend.days.map((d) => d.noon * 60) }], [trend]);
  const trueAzimuths = useMemo(
    () => eventAzimuths(trend, (ms) => sunAt(props.location, ms).azimuth),
    [trend, props.location],
  );
  const shownAzimuth = (azimuth: number | null) =>
    azimuth === null ? null : azimuthFor(azimuth, props.north === 'magnetic' ? props.declination : undefined);
  const directions = useMemo(
    () => [
      {
        className: 'wheel-stroke-golden',
        values: trueAzimuths.sunrise.map((a) => aroundDegrees(shownAzimuth(a), 90)),
      },
      {
        className: 'wheel-stroke-blue',
        values: trueAzimuths.sunset.map((a) => aroundDegrees(shownAzimuth(a), 270)),
      },
    ],
    [trueAzimuths, props.north, props.declination],
  );
  const axes = useMemo(() => {
    // A clock axis wraps at 24 (midnight is 0); a length of 24 hours stays 24.
    const hours = (series: Series[], clock: boolean): Axis => {
      const domain = hourDomain(series.flatMap((s) => s.values));
      return { domain, ticks: hourTicks(domain), format: (h) => String(clock ? ((h % 24) + 24) % 24 : h) };
    };
    const noonDomain = hourDomain(noon[0].values, 10);
    const degreesDomain = hourDomain(
      directions.flatMap((s) => s.values),
      10,
    );
    return {
      times: hours(times, true),
      length: hours(lengths, false),
      noon: { domain: noonDomain, ticks: hourTicks(noonDomain, 6, MINUTE_STEPS), format: formatMinutes },
      directions: {
        domain: degreesDomain,
        ticks: hourTicks(degreesDomain, 6, DEGREE_STEPS),
        format: (d: number) => String(((d % 360) + 360) % 360),
      },
    };
  }, [times, lengths, noon, directions]);
  const onPick = (index: number) => setPicked({ year, index });
  const day = marker === null ? null : trend.days[marker];

  const chart = (series: Series[], axis: Axis, ariaKey: TranslationKey) => (
    <TrendChart
      trend={trend}
      series={series}
      axis={axis}
      width={width}
      label={t(ariaKey).replace('{year}', String(year))}
      marker={marker}
      onPick={onPick}
    />
  );
  const legend = (first: TranslationKey, second: TranslationKey) => (
    <span class="wheel-legend-items">
      <span class="wheel-legend-item">
        <span class="wheel-line wheel-stroke-golden" />
        {t(first)}
      </span>
      <span class="wheel-legend-item">
        <span class="wheel-line wheel-stroke-blue" />
        {t(second)}
      </span>
    </span>
  );
  const north = t(props.declination === undefined ? 'north.true' : 'north.magnetic');
  const direction = (azimuth: number | null) => {
    if (azimuth === null) return undefined;
    const shown = azimuthFor(azimuth, props.north === 'magnetic' ? props.declination : undefined);
    return `${t('wheel.azimuth')} ${Math.round(shown) % 360}\u00b0 ${compassLabel(shown, language)}`;
  };

  return (
    <Section title={t('trend.title')}>
      <div ref={ref}>
        <span class="wd-hint">{t('trend.times')}</span>
        {legend('trend.sunrise', 'trend.sunset')}
        {chart(times, axes.times, 'trend.ariaTimes')}
        <span class="wd-hint">{t('trend.length')}</span>
        {legend('trend.legendDay', 'trend.legendNight')}
        {chart(lengths, axes.length, 'trend.ariaLength')}
        <span class="wd-hint">{t('trend.noon')}</span>
        {chart(noon, axes.noon, 'trend.ariaNoon')}
        <span class="wd-hint">{t('trend.azimuth').replace('{north}', north)}</span>
        {legend('trend.sunrise', 'trend.sunset')}
        {chart(directions, axes.directions, 'trend.ariaAzimuth')}
      </div>
      <dl class="wd-list" aria-live="polite">
        {day && (
          <>
            <Row label={t('trend.day')}>
              <span class="wheel-mono">{formatDateLabel(dateOfIndex(year, marker), language, true, false)}</span>
            </Row>
            {eventRow(t('trend.sunrise'), day.sunriseMs, day, zone, t, direction(trueAzimuths.sunrise[marker]))}
            {eventRow(t('trend.sunset'), day.sunsetMs, day, zone, t, direction(trueAzimuths.sunset[marker]))}
            <Row label={t('trend.solarNoon')}>
              <span class="wheel-mono">{formatTime(day.noonMs, zone)}</span>
            </Row>
            <Row label={t('trend.dayLength')}>
              <span class="wheel-mono">{formatDuration(day.length * 3600)}</span>
            </Row>
            <Row label={t('trend.nightLength')}>
              <span class="wheel-mono">{formatDuration(day.night * 3600)}</span>
            </Row>
          </>
        )}
      </dl>
    </Section>
  );
}
