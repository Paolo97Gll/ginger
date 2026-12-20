import { useMemo } from 'preact/hooks';

import { Section } from '../components/Controls';
import { apsides, type Apsis, APSIS_UNCERTAINTY_MS, localDateOf } from '../engine';
import { formatDateLabel } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { Row } from '../wheel/WheelDetail';
import { countdown } from './countdown';
import { isApproximate, seasonStatus } from './seasons';
import { formatTimeRange } from './timeRange';

const KM_PER_AU = 149_597_870.7;

/** Card of the year view with the perihelion and aphelion of the Earth's orbit, in the order they occur. */
export function YearOrbitCard(props: { year: number; timezone: string; now: number }) {
  const t = useT();
  const language = useLanguage();
  const { timezone, now } = props;
  const { perihelion, aphelion } = useMemo(() => apsides(props.year), [props.year]);
  const km = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const au = new Intl.NumberFormat(language, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const rows: [string, Apsis][] = [
    ['perihelion', perihelion],
    ['aphelion', aphelion],
  ];

  return (
    <Section title={t('orbit.title')}>
      {!isApproximate(perihelion.time) && <p class="wd-note">{t('orbit.uncertainty')}</p>}
      <dl class="wd-list">
        {rows.map(([name, apsis]) => {
          const status = seasonStatus(apsis.time, now);
          return (
            <Row
              key={name}
              label={t(`orbit.${name}` as TranslationKey)}
              hint={t('orbit.distance')
                .replace('{km}', km.format((apsis.distanceAu * KM_PER_AU) / 1e6))
                .replace('{au}', au.format(apsis.distanceAu))}
              note={status.past ? t('seasons.past') : countdown(status.remainingMs, t)}
            >
              <span class="wheel-mono">
                {formatDateLabel(localDateOf(apsis.time, timezone), language, true, false)}
              </span>
              {isApproximate(apsis.time) ? (
                <span class="wd-hint">{t('seasons.approximate')}</span>
              ) : (
                <span class="wheel-mono">
                  {formatTimeRange(
                    apsis.time - APSIS_UNCERTAINTY_MS,
                    apsis.time + APSIS_UNCERTAINTY_MS,
                    timezone,
                    language,
                  )}
                </span>
              )}
            </Row>
          );
        })}
      </dl>
    </Section>
  );
}
