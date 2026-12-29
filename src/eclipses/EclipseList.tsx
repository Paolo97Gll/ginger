import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';

import { useNow } from '../app/clock';
import { navigate } from '../app/nav';
import type { Location } from '../app/types';
import { Segmented, Toggle } from '../components/Controls';
import { icons } from '../components/Icons';
import { type EclipseCircumstances, type EclipseEntry, type EclipseFilter, visibleMaximum } from '../eclipse';
import { daysBetween, localDateOf } from '../engine';
import { EM_DASH, formatPlaceLine } from '../format';
import { useLanguage, useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { eclipseId, getCatalog } from './catalog';
import { farYears, formatDuration, formatEclipseDate, formatSeenObscuration } from './format';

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
  /** True for an eclipse already over: for the place when it sees it, otherwise for the whole Earth. */
  past: boolean;
}

/**
 * Rows of the list: the eclipses not over yet at `now`, preceded by the past ones with `showPast`. With `visibleHere` off the type is the catalog one (a hybrid
 * eclipse counts as total and as annular); with it on only the eclipses seen from the place, and the type is what the
 * place sees. Visibility comes from the catalog (cheap pre-screen, local circumstances only for the eclipses that pass
 * it, cached), so even the 463 rows cost a few milliseconds.
 */
export function buildRows(
  type: EclipseFilter,
  visibleHere: boolean,
  place: Location,
  now: number,
  showPast = false,
): EclipseRow[] {
  const catalog = getCatalog();
  const rows: EclipseRow[] = [];
  const filter = visibleHere ? 'all' : type;
  const firstUpcoming = catalog.upcoming(now)[0]?.index ?? Infinity;
  for (const entry of showPast ? catalog.list(filter) : catalog.upcoming(now, filter)) {
    const visible = catalog.isVisible(entry.index, place);
    if (visibleHere && !visible) continue;
    const circumstances = visible ? catalog.circumstances(entry.index, place) : null;
    if (visibleHere && type !== 'all' && visibleMaximum(circumstances).kind !== type) continue;
    const past = entry.index < firstUpcoming || (visible && circumstances.c4.time < now);
    if (past && !showPast) continue;
    rows.push({ entry, circumstances, past });
  }
  return rows;
}

const SHORT_KEYS: Record<string, TranslationKey> = {
  total: 'eclipse.short.total',
  annular: 'eclipse.short.annular',
  hybrid: 'eclipse.short.hybrid',
  partial: 'eclipse.short.partial',
};

function EclipseRowItem(props: { row: EclipseRow; now: number; timeZone: string; next: boolean; selected: boolean }) {
  const t = useT();
  const language = useLanguage();
  const { row, now } = props;
  const { entry, circumstances } = row;
  const { record, category } = entry;
  const id = eclipseId(record);
  // The date the place lives it, as in the detail and the tile; the catalog one when it is not seen there.
  const date = circumstances ? localDateOf(circumstances.max.time, props.timeZone) : record;
  // Negative when past.
  const days = daysBetween(localDateOf(now, props.timeZone), date);
  const years = farYears(days);

  let seen = t('eclipse.notVisible');
  if (circumstances) {
    const maximum = visibleMaximum(circumstances);
    const kind = t(`eclipse.kind.${maximum.kind}` as TranslationKey);
    const detail =
      maximum.kind === 'partial'
        ? formatSeenObscuration(maximum, language, t)
        : formatDuration(circumstances.centralDuration);
    seen = `${t('eclipse.visibleAs').replace('{kind}', kind)} · ${detail}`;
  }
  const ago =
    years !== null
      ? t('eclipse.listYearsAgo').replace('{n}', String(years))
      : days === -1
        ? t('eclipse.dayAgo')
        : t('eclipse.daysAgo').replace('{n}', String(-days));
  const away =
    row.past && days < 0
      ? ago
      : !circumstances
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
            <span class="date-long">{formatEclipseDate(date, language, { weekday: 'long', month: 'long' })}</span>
            <span class="date-medium">{formatEclipseDate(date, language, { weekday: 'short', month: 'long' })}</span>
            <span class="date-short">{formatEclipseDate(date, language)}</span>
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

/** Eclipses for the shared place: its name, type, visibility and past filters, opened on the next eclipse. */
export function EclipseList(props: { location: Location; selected?: string }) {
  const t = useT();
  const language = useLanguage();
  const { location } = props;
  // By the minute, as the Today tile: an eclipse leaves the list at its last local contact.
  const now = useNow(60_000);
  const [type, setType] = useState<EclipseFilter>('all');
  const [visibleHere, setVisibleHere] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const { latitude, longitude, elevation } = location;

  const rows = useMemo(
    () => buildRows(type, visibleHere, location, now, showPast),
    [type, visibleHere, showPast, latitude, longitude, elevation, now],
  );

  const next = rows.findIndex((row) => !row.past);

  // Whenever the filters or the place change: back to the top, or to the next eclipse when past ones are above it.
  // Only the list scrolls: scrollIntoView would also move the page.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const items = box.querySelectorAll('.eclipse-item');
    const target = showPast ? items[next < 0 ? items.length - 1 : next] : undefined;
    if (target) box.scrollTop += target.getBoundingClientRect().top - box.getBoundingClientRect().top;
    else box.scrollTop = 0;
  }, [type, visibleHere, showPast, latitude, longitude, elevation]);

  return (
    <div class="eclipse-list" ref={scroller}>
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
        <Toggle label={t('eclipse.filter.past')} checked={showPast} onChange={setShowPast} />
      </div>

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
              next={i === next}
              selected={props.selected === eclipseId(row.entry.record)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
