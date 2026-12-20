import { useMemo } from 'preact/hooks';

import { Section } from '../components/Controls';
import { formatDateLabel } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { Row } from '../wheel/WheelDetail';
import { sunAt } from './today';
import { dateOfIndex, twilightPeriods, type YearTrend } from './trendSeries';
import type { Location } from './types';

const LABELS: Record<number, string> = { [-6]: 'Civil', [-12]: 'Nautical', [-18]: 'Astronomical' };

/**
 * Card of the year view with the periods in which the night never gets dark (the Sun at solar midnight stays above
 * a twilight threshold) and those in which the day never gets light (the Sun at solar noon stays below it).
 */
export function YearNightsCard(props: { location: Location; trend: YearTrend }) {
  const t = useT();
  const language = useLanguage();
  const { location, trend } = props;
  const rows = useMemo(() => twilightPeriods(trend, (ms) => sunAt(location, ms).geometric), [trend, location]);
  const date = (index: number) => formatDateLabel(dateOfIndex(trend.year, index), language, false, false);

  return (
    <Section title={t('nights.title')}>
      {rows.length > 0 ? (
        <dl class="wd-list">
          {rows.map((row) => {
            const name = LABELS[row.elevation];
            const key = row.kind === 'night' ? `nights.${name.toLowerCase()}` : `nights.dark${name}`;
            return (
              <Row
                key={`${row.kind}${row.elevation}`}
                label={t(key as TranslationKey)}
                hint={t(`${key}Hint` as TranslationKey)}
              >
                <span class="wheel-mono">{t('nights.count').replace('{n}', String(row.days))}</span>
                {row.periods.map((period) => (
                  <span key={period.start} class="wheel-mono">
                    {period.start === period.end
                      ? date(period.start)
                      : `${date(period.start)} \u2013 ${date(period.end)}`}
                  </span>
                ))}
              </Row>
            );
          })}
        </dl>
      ) : (
        <span class="wd-hint">{t('nights.none')}</span>
      )}
    </Section>
  );
}
