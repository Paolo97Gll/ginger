import { formatRelative, type Translate } from '../format';

const MS_PER_HOUR = 3_600_000;

/** "in 22 h 52 min" under a day, "in 12 d 3 h" up to 100 days, then only days. */
export function countdown(ms: number, t: Translate): string {
  const days = Math.floor(ms / (24 * MS_PER_HOUR));
  if (days === 0) return formatRelative(ms, t);
  if (days >= 100) return t('seasons.days').replace('{d}', String(days));
  return t('seasons.countdown')
    .replace('{d}', String(days))
    .replace('{h}', String(Math.floor((ms % (24 * MS_PER_HOUR)) / MS_PER_HOUR)));
}
