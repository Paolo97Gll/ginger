import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

import { useNow } from '../app/clock';
import { navigate } from '../app/nav';
import type { Location } from '../app/types';
import { Segmented, Toggle } from '../components/Controls';
import { icons } from '../components/Icons';
import { type EclipseCircumstances, type EclipseEntry, type EclipseFilter } from '../eclipse';
import { EM_DASH, formatPlaceLine } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { eclipseId, getCatalog } from './catalog';
import { farYears, formatDuration, formatEclipseDate, formatObscuration } from './format';

const TYPES: { value: EclipseFilter; label: TranslationKey }[] = [
  { value: 'all', label: 'eclipse.filter.all' },
  { value: 'total', label: 'eclipse.filter.total' },
  { value: 'annular', label: 'eclipse.filter.annular' },
  { value: 'partial', label: 'eclipse.filter.partial' },
];

/** An eclipse of the list with what the place sees of it (null when it is not visible there). */
export interface EclipseRow {
  entry: EclipseEntry;
  circumstances: EclipseCircumstances | null;
}

const DAY_MS = 86_400_000;

/**
 * Rows of the list: the eclipses not over yet at `now`. With `visibleHere` off the type is the catalog one (a hybrid
 * eclipse counts as total and as annular); with it on only the eclipses seen from the place, and the type is what the
 * place sees. Visibility comes from the catalog (cheap pre-screen, local circumstances only for the eclipses that pass
 * it, cached), so even the 463 rows cost a few milliseconds.
 */
export function buildRows(type: EclipseFilter, visibleHere: boolean, place: Location, now: number): EclipseRow[] {
  const catalog = getCatalog();
  const rows: EclipseRow[] = [];
  for (const entry of catalog.upcoming(now, visibleHere ? 'all' : type)) {
    const visible = catalog.isVisible(entry.index, place);
    if (visibleHere && !visible) continue;
    const circumstances = visible ? catalog.circumstances(entry.index, place) : null;
    if (visibleHere && type !== 'all' && circumstances.kind !== type) continue;
    rows.push({ entry, circumstances });
  }
  return rows;
}

const SHORT_KEYS: Record<string, TranslationKey> = {
  total: 'eclipse.short.total',
  annular: 'eclipse.short.annular',
  hybrid: 'eclipse.short.hybrid',
  partial: 'eclipse.short.partial',
};

/** Whole days from the local date of `now` to the date of the eclipse (negative when past). */
function daysAway(row: EclipseRow, now: number, timeZone: string): number {
  const { year, month, day } = row.entry.record;
  const local = new Date(now).toLocaleDateString('en-CA', { timeZone });
  return Math.round((Date.UTC(year, month - 1, day) - Date.parse(`${local}T00:00:00Z`)) / DAY_MS);
}

function EclipseRowItem(props: { row: EclipseRow; now: number; timeZone: string; next: boolean; selected: boolean }) {
  const t = useT();
  const language = useLanguage();
  const { row, now } = props;
  const { entry, circumstances } = row;
  const { record, category } = entry;
  const id = eclipseId(record);
  const days = daysAway(row, now, props.timeZone);
  const years = farYears(days);

  let seen = t('eclipse.notVisible');
  if (circumstances) {
    const kind = t(`eclipse.kind.${circumstances.kind}` as TranslationKey);
    const detail =
      circumstances.kind === 'partial'
        ? formatObscuration(circumstances.obscuration, language)
        : formatDuration(circumstances.centralDuration);
    seen = `${t('eclipse.visibleAs').replace('{kind}', kind)} · ${detail}`;
  }
  const away = !circumstances
    ? EM_DASH
    : days === 0
      ? t('eclipse.today')
      : days > 0
        ? years !== null
          ? t('eclipse.inYears').replace('{n}', String(years))
          : t('eclipse.inDays').replace('{n}', String(days))
        : '';

  return (
    <li class="eclipse-item" data-next={props.next ? '' : undefined}>
      <button
        class="eclipse-row"
        aria-current={props.selected ? 'page' : undefined}
        onClick={() => navigate(`eclipses/${id}`)}
      >
        <span class={`dot-type dot-${category}`} aria-hidden="true" />
        <span class="eclipse-row-main">
          <span class="eclipse-row-date">
            {/* Three spellings, one shown: the row width (CSS container query) decides how much of the names fits. */}
            <span class="date-long">{formatEclipseDate(record, language, { weekday: 'long', month: 'long' })}</span>
            <span class="date-medium">{formatEclipseDate(record, language, { weekday: 'short', month: 'long' })}</span>
            <span class="date-short">{formatEclipseDate(record, language)}</span>
            {props.next && <span class="tag tag-next">{t('eclipse.next')}</span>}
          </span>
          <span class="eclipse-row-sub">
            {t(SHORT_KEYS[category])} · {seen}
          </span>
        </span>
        <span class="eclipse-row-away">{away}</span>
        <span class="chevron" aria-hidden="true">
          {icons.next}
        </span>
      </button>
    </li>
  );
}

/** Upcoming eclipses for the shared place: its name, type and visibility filters, rows from the next eclipse. */
export function EclipseList(props: { location: Location; selected?: string }) {
  const t = useT();
  const language = useLanguage();
  const { location } = props;
  // Rows only show days and hide an eclipse hours after its maximum, so an hourly tick is plenty.
  const now = useNow(3_600_000);
  const [type, setType] = useState<EclipseFilter>('all');
  const [visibleHere, setVisibleHere] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const { latitude, longitude, elevation } = location;

  const rows = useMemo(
    () => buildRows(type, visibleHere, location, now),
    [type, visibleHere, latitude, longitude, elevation, now],
  );

  // Back to the first (next) eclipse whenever the filters or the place change.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [type, visibleHere, latitude, longitude, elevation]);

  return (
    <div class="eclipse-list">
      <header class="today-head">
        <div class="today-title">
          <h1 class="title">{t('tab.eclipses')}</h1>
          <p class="subtitle place-detail">{formatPlaceLine(location, language, t)}</p>
        </div>
      </header>

      <div class="card eclipse-filters">
        <Segmented<EclipseFilter>
          label={t('eclipse.filter.type')}
          hideLabel
          value={type}
          options={TYPES.map((item) => ({ value: item.value, label: t(item.label) }))}
          onChange={setType}
        />
        <Toggle label={t('eclipse.filter.visible')} checked={visibleHere} onChange={setVisibleHere} />
      </div>

      <div class="eclipse-scroll" ref={scroller}>
        {rows.length === 0 ? (
          <p class="muted">{t('eclipse.empty')}</p>
        ) : (
          <ul class="eclipse-rows" aria-label={t('eclipse.listLabel')}>
            {rows.map((row, i) => (
              <EclipseRowItem
                key={row.entry.index}
                row={row}
                now={now}
                timeZone={location.timezone}
                next={i === 0}
                selected={props.selected === eclipseId(row.entry.record)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
