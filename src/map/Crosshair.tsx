import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

import { placeAt } from '../app/coordinates';
import { favoritesStore } from '../app/favorites';
import { distanceMetres, locationStore } from '../app/location';
import { navigate } from '../app/nav';
import type { Location } from '../app/types';
import { icons } from '../components/Icons';
import { formatPlaceTitle } from '../format';
import { useLanguage, useT } from '../i18n';
import type { MapView } from './MapView';
import type { LngLat } from './night';

/** Below this distance from the place the crosshair was opened on, the map has not been moved. */
const UNMOVED_M = 50;

/** Room left between the middle of the sight and the panel under it. */
const SIGHT_CLEARANCE_PX = 48;

/**
 * Crosshair mode: the map moves under a fixed sight and the point at the centre can be used or saved. `initial` is the
 * place it was opened on (from Places): while the map has not moved it is kept as it is, with its name and elevation.
 */
export function Crosshair(props: {
  view: MapView;
  initial: Location | null;
  onBack: () => void;
  onAdded: (place: Location) => void;
}) {
  const t = useT();
  const language = useLanguage();
  const [centre, setCentre] = useState<LngLat>(() => props.view.centre());
  const [name, setName] = useState('');
  const [pending, setPending] = useState<{ place: Location; near: Location } | null>(null);
  const [failed, setFailed] = useState(false);
  const panel = useRef<HTMLElement>(null);
  // On short screens the panel would cover the middle of the map: the centre (and the sight on it) moves up.
  const [padding, setPadding] = useState(0);
  useLayoutEffect(() => {
    const { offsetTop, offsetParent } = panel.current;
    const height = (offsetParent as HTMLElement | null)?.clientHeight ?? 0;
    const next = Math.max(0, height - 2 * (offsetTop - SIGHT_CLEARANCE_PX));
    setPadding(next);
    props.view.setBottomPadding(next);
  }, [props.view]);
  useEffect(() => () => props.view.setBottomPadding(0), [props.view]);

  useEffect(
    () =>
      props.view.watchCentre((next) => {
        setCentre(next);
        setPending(null);
      }),
    [props.view],
  );

  const [longitude, latitude] = centre;
  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const west = language === 'it' ? 'O' : 'W';
  const coordinates =
    `${number.format(Math.abs(latitude))}° ${latitude >= 0 ? 'N' : 'S'} · ` +
    `${number.format(Math.abs(longitude))}° ${longitude >= 0 ? 'E' : west}`;

  async function point(): Promise<Location> {
    const { initial } = props;
    const given = name.trim();
    if (initial && distanceMetres(initial.latitude, initial.longitude, latitude, longitude) < UNMOVED_M) {
      return given ? { ...initial, name: given, nameIt: undefined, source: 'city' } : initial;
    }
    return placeAt({ latitude, longitude }, given);
  }

  async function withPoint(action: (place: Location) => void) {
    try {
      setFailed(false);
      action(await point());
    } catch {
      setFailed(true);
    }
  }

  const use = (place: Location) => {
    locationStore.selectPlace(place);
    navigate('#today');
  };
  const save = (place: Location) => {
    favoritesStore.add(place);
    props.onAdded(place);
  };
  const add = (place: Location) => {
    const near = favoritesStore.findNear(place);
    if (near) setPending({ place, near });
    else save(place);
  };

  return (
    <>
      <div class="map-sight" aria-hidden="true" style={{ top: `calc((100% - ${padding}px) / 2 - 2rem)` }}>
        <svg viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="14" />
          <circle cx="32" cy="32" r="2" class="map-sight-dot" />
          <path d="M32 6v16M32 42v16M6 32h16M42 32h16" />
        </svg>
      </div>
      <button class="btn btn-secondary map-back" onClick={props.onBack}>
        {icons.prev}
        {t('map.newPoint')}
      </button>
      <section class="card map-card map-pick" ref={panel}>
        <p class="muted">{t('map.pickHint')}</p>
        <p class="map-mono">{coordinates}</p>
        <input
          class="search-input"
          type="text"
          autoComplete="off"
          autoCapitalize="words"
          aria-label={t('places.coords.name')}
          placeholder={t('places.coords.name')}
          value={name}
          onInput={(event) => setName(event.currentTarget.value)}
        />
        {failed && (
          <p class="notice" role="alert">
            {t('places.coords.error.resolve')}
          </p>
        )}
        {pending && (
          <p class="notice" role="status">
            {t('places.duplicate').replace('{name}', formatPlaceTitle(pending.near, language, t))}
          </p>
        )}
        <div class="map-actions">
          {pending ? (
            <>
              <button class="btn btn-primary" onClick={() => save(pending.place)}>
                {t('places.addAnyway')}
              </button>
              <button class="btn btn-secondary" onClick={() => setPending(null)}>
                {t('places.cancel')}
              </button>
            </>
          ) : (
            <>
              <button class="btn btn-secondary" onClick={() => void withPoint(use)}>
                {t('map.usePoint')}
              </button>
              <button class="btn btn-primary" onClick={() => void withPoint(add)}>
                {icons.star}
                {t('map.add')}
              </button>
            </>
          )}
        </div>
      </section>
    </>
  );
}
