import { useMemo, useState } from 'preact/hooks';

import { explorationStore, useExploration } from '../app/exploration';
import { secondOfDayOf } from '../app/today';
import type { Location } from '../app/types';
import { icons } from '../components/Icons';
import { endOfLocalDate, localDateOf, startOfLocalDate } from '../engine';
import { formatDateLabel, formatTime } from '../format';
import { useLanguage, useT } from '../i18n';
import { lightGradient } from './status';

/** The time shown by the map: a pill that opens the 24 h slider of the local day of the current place. */
export function TimeControl(props: { place: Location | null; timeZone: string; instant: number }) {
  const t = useT();
  const language = useLanguage();
  const exploration = useExploration();
  const [open, setOpen] = useState(false);
  const { place, timeZone, instant } = props;
  const date = exploration?.date ?? localDateOf(instant, timeZone);
  const secondOfDay = exploration?.secondOfDay ?? secondOfDayOf(instant, timeZone);
  const time = formatTime(instant, timeZone);
  const dateLabel = formatDateLabel(date, language, date.year !== localDateOf(Date.now(), timeZone).year);
  const gradient = useMemo(
    () => place && lightGradient(place, startOfLocalDate(date, timeZone), endOfLocalDate(date, timeZone)),
    [place, timeZone, date.year, date.month, date.day],
  );

  const slide = (event: Event) => {
    const seconds = Number((event.currentTarget as HTMLInputElement).value);
    explorationStore.explore({ date, secondOfDay: seconds, timeTouched: true }, timeZone);
  };

  return (
    <div class={exploration ? 'map-time map-time-exploring' : 'map-time'}>
      <button class="btn btn-secondary map-time-pill" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="map-time-state">{t(exploration ? 'explore.title' : 'map.now')}</span>
        <span class="map-mono">{time}</span>
        <span class="map-time-chevron">{open ? icons.up : icons.down}</span>
      </button>
      {open && (
        <div class="card map-time-panel">
          <div class="map-time-head">
            <span class="muted">{`${t('explore.time')} · ${dateLabel}`}</span>
            <span class="map-mono">{time}</span>
          </div>
          <input
            class="map-slider"
            type="range"
            min="0"
            max="86340"
            step="60"
            aria-label={t('explore.time')}
            aria-valuetext={time}
            value={Math.floor(secondOfDay / 60) * 60}
            style={gradient ? { '--track': gradient } : undefined}
            onInput={slide}
          />
          <div class="map-slider-ticks" aria-hidden="true">
            {['00', '06', '12', '18', '24'].map((hour) => (
              <span key={hour}>{hour}</span>
            ))}
          </div>
          {exploration && (
            <button class="btn btn-secondary" onClick={() => explorationStore.leave()}>
              {icons.reset}
              {t('today.reset')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
