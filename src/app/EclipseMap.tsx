import '../map/map.css';

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

import { icons } from '../components/Icons';
import { eclipsePath, grazingBand, obscurationContours } from '../eclipse';
import { findEntry, getCatalog } from '../eclipses/catalog';
import { formatPlaceTitle } from '../format';
import { useLanguage, useT } from '../i18n';
import { DownloadBar } from '../map/DownloadBar';
import { EclipseCard } from '../map/EclipseCard';
import { eclipseGeoJson } from '../map/eclipseGeoJson';
import { MapButtons, useLocate } from '../map/MapButtons';
import { MapView } from '../map/MapView';
import { openEclipsePoint, takeEclipseView } from '../map/request';
import { placeAt } from './coordinates';
import { useLocationState } from './location';
import { goBackTo } from './nav';
import { useSettings } from './settings';
import type { Location } from './types';

const WIDE = '(min-width: 48rem)';

/**
 * The map of one eclipse (`#map/eclipse/<date>`): its path and zones of obscuration on the map with the night of
 * the greatest eclipse, and what is seen at a tapped point. The time shared with Today is left alone.
 */
export default function EclipseMap(props: { id: string }) {
  const t = useT();
  const language = useLanguage();
  const { location } = useLocationState();
  const { mapProjection } = useSettings();
  const entry = findEntry(getCatalog(), props.id);
  const path = useMemo(() => entry && eclipsePath(entry.record), [entry]);
  const [left] = useState(() => takeEclipseView(props.id));

  const container = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [broken, setBroken] = useState(false);
  const [selected, setSelected] = useState<Location | null>(left?.selected ?? null);
  const { locate, noPosition, clearNoPosition } = useLocate(view);
  // Only the answer to the latest tap counts.
  const request = useRef(0);

  const select = (place: Location | null) => {
    request.current++;
    clearNoPosition();
    setSelected(place);
  };

  const selectPoint = async (longitude: number, latitude: number) => {
    const token = ++request.current;
    try {
      const place = await placeAt({ latitude, longitude }, '');
      if (token !== request.current) return;
      clearNoPosition();
      setSelected(place);
    } catch {
      // No time zone there: there is nothing to show.
    }
  };

  useEffect(() => {
    if (!path) return;
    let map: MapView;
    try {
      map = new MapView(container.current, {
        time: path.greatest.time,
        language,
        projection: mapProjection,
        centre: [path.greatest.longitude, path.greatest.latitude],
        eclipse: eclipseGeoJson(path, obscurationContours(entry.record), grazingBand(entry.record, path)),
        camera: left?.camera,
        onTap: (longitude, latitude) => void selectPoint(longitude, latitude),
      });
    } catch {
      setBroken(true);
      return;
    }
    setView(map);
    return () => map.destroy();
  }, []);

  useEffect(() => view?.setLanguage(language), [view, language]);

  useEffect(() => {
    view?.setPins([
      ...(location
        ? [
            {
              kind: location.source === 'gps' ? ('here' as const) : ('place' as const),
              longitude: location.longitude,
              latitude: location.latitude,
              name: `${t('places.current')}: ${formatPlaceTitle(location, language, t)}`,
              onClick: () => select(location),
            },
          ]
        : []),
      ...(selected ? [{ kind: 'selected' as const, longitude: selected.longitude, latitude: selected.latitude }] : []),
    ]);
  }, [view, location, selected, language]);

  // On a narrow screen the card covers the bottom of the map: keep the selected point above it.
  useEffect(() => {
    const card = side.current?.querySelector<HTMLElement>('.map-point');
    if (!view || !selected || !card || window.matchMedia(WIDE).matches) return;
    view.reveal([selected.longitude, selected.latitude], container.current.clientHeight - card.offsetHeight);
  }, [view, selected]);

  const close = () => goBackTo(`#eclipses/${props.id}`);
  if (!entry) {
    return (
      <p class="muted">
        {t('eclipse.notFound')} <a href="#eclipses">{t('nav.back')}</a>
      </p>
    );
  }
  const { record, category } = entry;
  const date = new Intl.DateTimeFormat(language === 'it' ? 'it-IT' : 'en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(Date.UTC(record.year, record.month - 1, record.day));

  return (
    <div class="map-screen">
      <h1 class="sr-only">{t('map.eclipse.title')}</h1>
      <div class="map-area">
        <div class="map-canvas" ref={container} aria-label={t('map.label')} />
        {broken && <p class="muted map-broken">{t('map.broken')}</p>}
        <button class="btn btn-secondary map-back" aria-label={t('map.eclipse.back')} onClick={close}>
          {icons.prev}
          {t(category === 'hybrid' ? 'map.eclipse.hybrid' : `eclipse.short.${category}`)} · {date}
        </button>
        {view && <MapButtons view={view} onLocate={locate} />}
        {!selected && <DownloadBar />}
        {noPosition && (
          <p class="notice map-message" role="status">
            {t('map.noPosition')}
          </p>
        )}
      </div>
      <aside class="map-side" ref={side}>
        {selected && (
          <EclipseCard
            key={`${selected.latitude},${selected.longitude}`}
            entry={entry}
            path={path}
            place={selected}
            onDetail={() => openEclipsePoint({ id: props.id, selected, camera: view.camera() })}
            onClose={() => select(null)}
          />
        )}
        {/* Shown only in the side panel of wide screens, like the favorites of the map. */}
        <section class="card map-favorites">
          <h2>{t('map.eclipse.title')}</h2>
          <p class="muted">{t('map.eclipse.hint')}</p>
        </section>
      </aside>
    </div>
  );
}
