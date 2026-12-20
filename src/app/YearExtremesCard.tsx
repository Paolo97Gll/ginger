import { useMemo } from 'preact/hooks';

import { Section } from '../components/Controls';
import { formatDateLabel, formatTime } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { formatDuration, formatElevation } from '../wheel/values';
import { Row } from '../wheel/WheelDetail';
import { sunAt } from './today';
import { dateOfIndex, type DayPeriod, type Extreme, yearExtremes, type YearTrend } from './trendSeries';
import type { Location } from './types';

/** Date and value are one run of text that wraps only between them: on one line when it fits, else on two. */
const unbreakable = (text: string) => text.replace(/ /g, '\u00a0');

/** A row of the card: the days (a date, or a period) and the value reached on them. */
interface Line {
  key: string;
  label: string;
  days: DayPeriod[];
  value: string;
}

/**
 * Card of the year view with the extreme days of the year: day and night length (over a period when several days
 * reach it, as in the midnight sun), sunrise, sunset and noon elevation. Rows without data are left out, and a
 * sunrise or sunset that happens on one day only is a single row.
 */
export function YearExtremesCard(props: { location: Location; trend: YearTrend }) {
  const t = useT();
  const language = useLanguage();
  const { location, trend } = props;
  const extremes = useMemo(() => yearExtremes(trend, (ms) => sunAt(location, ms).elevation), [trend, location]);
  const date = (index: number) => formatDateLabel(dateOfIndex(trend.year, index), language, false, false);
  const period = ({ start, end }: DayPeriod) => (start === end ? date(start) : `${date(start)} \u2013 ${date(end)}`);

  const lines: Line[] = [];
  const duration = (key: 'longest' | 'shortest' | 'longestNight' | 'shortestNight', label: TranslationKey) => {
    const extreme = extremes[key];
    if (extreme)
      lines.push({ key, label: t(label), days: extreme.periods, value: formatDuration(extreme.value * 3600) });
  };
  const single = (key: string, label: string, extreme: Extreme | null, value: string | null) => {
    if (extreme) lines.push({ key, label, days: [{ start: extreme.index, end: extreme.index }], value });
  };
  const time = (extreme: Extreme | null) => extreme && formatTime(extreme.ms, location.timezone);
  const event = (
    [first, last]: ['earliestSunrise' | 'earliestSunset', 'latestSunrise' | 'latestSunset'],
    [firstLabel, lastLabel]: [TranslationKey, TranslationKey],
    alone: TranslationKey,
  ) => {
    const early = extremes[first];
    const late = extremes[last];
    if (early && late && early.index === late.index) {
      single(first, t(alone), early, time(early));
    } else {
      single(first, t(firstLabel), early, time(early));
      single(last, t(lastLabel), late, time(late));
    }
  };
  const elevation = (key: 'highestSun' | 'lowestSun', label: TranslationKey) => {
    const extreme = extremes[key];
    single(key, t(label), extreme, extreme && `${formatElevation(extreme.value)}\u00b0`);
  };
  duration('longest', 'extremes.longest');
  duration('shortest', 'extremes.shortest');
  duration('longestNight', 'extremes.longestNight');
  duration('shortestNight', 'extremes.shortestNight');
  event(['earliestSunrise', 'latestSunrise'], ['extremes.earliestSunrise', 'extremes.latestSunrise'], 'trend.sunrise');
  event(['earliestSunset', 'latestSunset'], ['extremes.earliestSunset', 'extremes.latestSunset'], 'trend.sunset');
  elevation('highestSun', 'extremes.highestSun');
  elevation('lowestSun', 'extremes.lowestSun');

  return (
    <Section title={t('extremes.title')}>
      <dl class="wd-list">
        {lines.map(({ key, label, days, value }) => (
          <Row key={key} label={label}>
            {days.map((range, i) => {
              const text = unbreakable(period(range));
              return (
                <span key={range.start} class="wheel-mono">
                  {i === days.length - 1 ? `${text}\u00a0 ${unbreakable(value)}` : text}
                </span>
              );
            })}
          </Row>
        ))}
      </dl>
    </Section>
  );
}
