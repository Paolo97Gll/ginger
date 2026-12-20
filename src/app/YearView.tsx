import '../wheel/wheel.css';

import { useMemo, useState } from 'preact/hooks';

import { Section } from '../components/Controls';
import { icons } from '../components/Icons';
import { localDateOf, solarYear } from '../engine';
import { formatDateLabel, formatTime } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { Row } from '../wheel/WheelDetail';
import { useInstant } from './clock';
import { countdown } from './countdown';
import { seasonRows, seasonStatus } from './seasons';
import { useSettings } from './settings';
import { MAX_YEAR, MIN_YEAR } from './TodayTab';
import { buildTrend } from './trendSeries';
import type { Location, NorthMode } from './types';
import { YearExtremesCard } from './YearExtremesCard';
import { YearNightsCard } from './YearNightsCard';
import { YearOrbitCard } from './YearOrbitCard';
import { YearTrendCard } from './YearTrendCard';

const MS_PER_HOUR = 3_600_000;

/**
 * Year view of Today: navigation by year and the cards with year-wide data (for now the seasons). `instant` is the
 * frozen instant of an exploration; without it the live clock is used.
 */
export function YearView(props: {
  location: Location;
  initialYear: number;
  instant?: number;
  north: NorthMode;
  /** Magnetic declination (east positive) when the directions use magnetic north. */
  declination?: number;
}) {
  const t = useT();
  const language = useLanguage();
  const { location } = props;
  const zone = location.timezone;
  const [year, setYear] = useState(props.initialYear);
  const now = useInstant(props.instant, 60_000);
  const { elevationCorrection } = useSettings();
  // One computation of the year (about 20 ms) shared by the cards that draw from it.
  const trend = useMemo(
    () => buildTrend(solarYear(location, year, zone, { elevationCorrection })),
    [location.latitude, location.longitude, location.elevation, zone, year, elevationCorrection],
  );
  const shown = localDateOf(now, zone);
  const rows = useMemo(() => seasonRows(year, location.latitude), [year, location.latitude]);
  // Exploring means a year other than the current one in the time zone of the place.
  const currentYear = localDateOf(Date.now(), zone).year;
  const exploring = year !== currentYear;
  const step = (delta: number) => setYear((value) => Math.min(MAX_YEAR, Math.max(MIN_YEAR, value + delta)));

  return (
    <div class="year-view">
      <div class={exploring ? 'when when-exploring' : 'when'} role="group" aria-label={t('year.year')}>
        <span class="when-state" role="status">
          {t('explore.title')}
        </span>
        <div class="when-day">
          <button class="icon-btn" aria-label={t('year.prev')} disabled={year <= MIN_YEAR} onClick={() => step(-1)}>
            {icons.prev}
          </button>
          <span class="date-pick">
            <span class="date-label">{year}</span>
          </span>
          <button class="icon-btn" aria-label={t('year.next')} disabled={year >= MAX_YEAR} onClick={() => step(1)}>
            {icons.next}
          </button>
        </div>
        <button
          class={`btn when-reset year-reset ${exploring ? 'btn-primary' : 'btn-secondary'}`}
          aria-label={t('today.reset')}
          title={t('today.reset')}
          disabled={!exploring}
          onClick={() => setYear(currentYear)}
        >
          {icons.reset}
        </button>
      </div>

      <div class="year-body">
        <div class="year-col">
          <Section title={t('seasons.title')}>
            <dl class="wd-list">
              {rows.map((row) => {
                const season = t(`seasons.${row.season}` as TranslationKey);
                const days = String(Math.round(row.durationMs / (24 * MS_PER_HOUR)));
                const lasts = t('seasons.lasts').replace('{season}', season).replace('{days}', days);
                const status = seasonStatus(row.time, now);
                return (
                  <Row
                    key={row.season}
                    label={t(`seasons.event.${row.season}` as TranslationKey)}
                    hint={row.durationApproximate ? `${lasts} · ${t('seasons.approximate')}` : lasts}
                    note={status.past ? t('seasons.past') : countdown(status.remainingMs, t)}
                  >
                    <span class="wheel-mono">
                      {formatDateLabel(localDateOf(row.time, zone), language, true, false)}
                    </span>
                    {row.approximate ? (
                      <span class="wd-hint">{t('seasons.approximate')}</span>
                    ) : (
                      <span class="wheel-mono">{formatTime(row.time, zone)}</span>
                    )}
                  </Row>
                );
              })}
            </dl>
          </Section>
          <YearOrbitCard year={year} timezone={zone} now={now} />
          <YearExtremesCard location={location} trend={trend} />
        </div>
        <div class="year-col">
          <YearTrendCard
            location={location}
            trend={trend}
            shown={shown}
            north={props.north}
            declination={props.declination}
          />
          <YearNightsCard location={location} trend={trend} />
        </div>
      </div>
    </div>
  );
}

export default YearView;
