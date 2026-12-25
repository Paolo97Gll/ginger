import '../map/map.css';

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

import { icons } from '../components/Icons';
import { formatPlaceTitle, formatTime } from '../format';
import { useLanguage, useT } from '../i18n';
import { Crosshair } from '../map/Crosshair';
import { DownloadBar } from '../map/DownloadBar';
import { MapButtons, useLocate } from '../map/MapButtons';
import { MapView } from '../map/MapView';
import { PointCard } from '../map/PointCard';
import { takePick } from '../map/request';
import { type NextSun, PHASE_COLOR, placeStatus } from '../map/status';
import { TimeControl } from '../map/TimeControl';
import { useInstant } from './clock';
import { placeAt } from './coordinates';
import { useExploration } from './exploration';
import { useFavorites } from './favorites';
import { useLocationState } from './location';
import { useSettings } from './settings';
import { explorationInstant } from './today';
import type { Location } from './types';

/** From this width the card and the favorites sit in a side panel. */
const WIDE = '(min-width: 48rem)';

/** Map tab: the map with day and night, the favorites, the card of a point and the crosshair to add one. */
export default function MapTab() {
  const t = useT();
  const language = useLanguage();
  const settings = useSettings();
  const favorites = useFavorites();
  const { location } = useLocationState();
  const exploration = useExploration();
  // The time is the local time of the current place; before one is chosen, of the device.
  const zone = location?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const instant = useInstant(exploration ? explorationInstant(exploration, zone) : undefined, 60_000);

  const container = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [broken, setBroken] = useState(false);
  const [selected, setSelected] = useState<Location | null>(null);
  const [picking, setPicking] = useState<{ initial: Location | null } | null>(null);
  const { locate, noPosition, clearNoPosition } = useLocate(view);
  // Only the answer to the latest tap counts.
  const request = useRef(0);
  const pickingRef = useRef(false);
  pickingRef.current = picking !== null;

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
    const pick = takePick();
    let map: MapView;
    try {
      map = new MapView(container.current, {
        time: instant,
        language,
        projection: settings.mapProjection,
        centre: location ? [location.longitude, location.latitude] : [0, 20],
        onTap: (longitude, latitude) => {
          if (!pickingRef.current) void selectPoint(longitude, latitude);
        },
      });
    } catch {
      setBroken(true);
      return;
    }
    if (pick) {
      map.flyTo([pick.longitude, pick.latitude], 10);
      setPicking({ initial: pick });
    }
    setView(map);
    return () => map.destroy();
  }, []);

  useEffect(() => view?.setTime(instant), [view, instant]);
  useEffect(() => view?.setLanguage(language), [view, language]);

  const rows = useMemo(
    () =>
      favorites.map((place) => ({
        place,
        name: formatPlaceTitle(place, language, t),
        ...placeStatus(place, instant, { elevationCorrection: settings.elevationCorrection }),
      })),
    [favorites, instant, language, settings.elevationCorrection],
  );

  const nextTime = (place: Location, next: NextSun) =>
    next.time === undefined ? '' : formatTime(next.time, place.timezone);
  const polar = (next: NextSun) => t(next.kind === 'polarNight' ? 'map.polarNight' : 'map.midnightSun');

  useEffect(() => {
    view?.setPins([
      ...rows.map(({ place, name, phase, next }) => ({
        kind: 'favorite' as const,
        longitude: place.longitude,
        latitude: place.latitude,
        name,
        color: PHASE_COLOR[phase],
        detail:
          next.time === undefined
            ? polar(next).toLowerCase()
            : `${next.kind === 'sunrise' ? '↑' : '↓'} ${nextTime(place, next)}`,
        onClick: () => !pickingRef.current && select(place),
      })),
      // Last, so that it stays on top of a favorite at the same spot.
      ...(location
        ? [
            {
              kind: location.source === 'gps' ? ('here' as const) : ('place' as const),
              longitude: location.longitude,
              latitude: location.latitude,
              name: `${t('places.current')}: ${formatPlaceTitle(location, language, t)}`,
              onClick: () => !pickingRef.current && select(location),
            },
          ]
        : []),
      ...(selected && !picking
        ? [{ kind: 'selected' as const, longitude: selected.longitude, latitude: selected.latitude }]
        : []),
    ]);
  }, [view, rows, location, selected, picking]);

  // On a narrow screen the card covers the bottom of the map: keep the selected point above it.
  useEffect(() => {
    const card = side.current?.querySelector<HTMLElement>('.map-point');
    if (!view || !selected || !card || window.matchMedia(WIDE).matches) return;
    view.reveal([selected.longitude, selected.latitude], container.current.clientHeight - card.offsetHeight);
  }, [view, selected]);

  const addPoint = () => {
    const centre = selected ? ([selected.longitude, selected.latitude] as [number, number]) : view.centre();
    view.flyTo(centre, 4);
    select(null);
    setPicking({ initial: null });
  };

  return (
    <div class={picking ? 'map-screen map-picking' : 'map-screen'}>
      <h1 class="sr-only">{t('tab.map')}</h1>
      <div class="map-area">
        <div class="map-canvas" ref={container} aria-label={t('map.label')} />
        {broken && <p class="muted map-broken">{t('map.broken')}</p>}
        {!picking && <TimeControl place={location} timeZone={zone} instant={instant} />}
        {view && (
          <MapButtons view={view} onLocate={locate}>
            {!picking && (
              <button class="icon-btn" aria-label={t('map.addPoint')} onClick={addPoint}>
                {icons.addPoint}
              </button>
            )}
          </MapButtons>
        )}
        {!picking && !selected && <DownloadBar />}
        {noPosition && (
          <p class="notice map-message" role="status">
            {t('map.noPosition')}
          </p>
        )}
        {picking && view && (
          <Crosshair
            view={view}
            initial={picking.initial}
            onBack={() => setPicking(null)}
            onAdded={(place) => {
              setPicking(null);
              select(place);
            }}
          />
        )}
      </div>
      <aside class="map-side" ref={side}>
        {selected && !picking && (
          <PointCard
            key={`${selected.latitude},${selected.longitude}`}
            place={selected}
            instant={instant}
            onClose={() => select(null)}
          />
        )}
        <section class="card map-favorites">
          <h2>{t('places.favorites')}</h2>
          {rows.length === 0 ? (
            <p class="muted">{t('places.empty')}</p>
          ) : (
            <ul class="map-rows">
              {rows.map(({ place, name, phase, next }, i) => (
                <li key={`${i}-${place.latitude},${place.longitude}`}>
                  <button
                    class="map-row"
                    onClick={() => {
                      select(place);
                      view?.flyTo([place.longitude, place.latitude]);
                    }}
                  >
                    <span class="map-dot" style={{ background: PHASE_COLOR[phase] }} aria-hidden="true" />
                    <span class="map-row-name">{name}</span>
                    <span class="map-row-detail">
                      {next.time === undefined
                        ? polar(next)
                        : `${t(next.kind === 'sunrise' ? 'sun.sunrise' : 'sun.sunset')} ${nextTime(place, next)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
