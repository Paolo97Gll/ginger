import { useEffect, useRef, useState } from 'preact/hooks';

import { icons } from '../components/Icons';
import { formatCoordinates, formatPlaceLine, formatPlaceTitle } from '../format';
import { type Language, useLanguage, useT } from '../i18n';
import { requestPick } from '../map/request';
import { CitySearch } from './CitySearch';
import { parseCoordinates, placeAt } from './coordinates';
import { favoritesStore, useFavorites } from './favorites';
import { type OnlineResult, searchOnline } from './geocoding';
import { cityPlace, locationStore, useLocationState } from './location';
import { navigate } from './nav';
import type { Location } from './types';

type Translate = ReturnType<typeof useT>;

/** Makes the place the current one and goes to the dashboard. */
function choosePlace(place: Location): void {
  locationStore.selectPlace(place);
  navigate('#today');
}

/** Opens the map crosshair on the place. */
function showOnMap(place: Location): void {
  requestPick(place);
  navigate('#map');
}

/** Elevation line such as "122 m". */
function formatElevation(metres: number): string {
  return `${Math.round(metres)} m`;
}

/**
 * Online fallback, shown when the offline search finds nothing. It only searches on the button tap and says before
 * that the typed text is sent to Open-Meteo.
 */
function OnlineSearch(props: { query: string; language: Language; t: Translate; onPick: (place: Location) => void }) {
  const { t } = props;
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'offline' | OnlineResult[]>('idle');

  async function search() {
    setState('loading');
    try {
      setState(await searchOnline(props.query, props.language));
    } catch {
      setState(navigator.onLine === false ? 'offline' : 'error');
    }
  }

  if (Array.isArray(state)) {
    return state.length === 0 ? (
      <p class="muted search-empty">{t('places.online.none')}</p>
    ) : (
      <ul class="search-results">
        {state.map((result, i) => (
          <li key={i}>
            <button class="search-result" onClick={() => props.onPick(result.place)}>
              <span class="search-name">{result.place.name}</span>
              <span class="search-detail">{result.detail}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div class="online-search">
      <p class="muted">{t('places.online.notice')}</p>
      {state === 'offline' && <p class="muted">{t('places.online.offline')}</p>}
      {state === 'error' && <p class="muted">{t('places.online.error')}</p>}
      <div class="welcome-actions">
        <button class="btn btn-secondary" disabled={state === 'loading'} onClick={() => void search()}>
          {state === 'loading' ? t('places.online.searching') : t('places.online.search')}
        </button>
      </div>
    </div>
  );
}

/** Coordinates entry: one field for "latitude, longitude" and an optional name; submitting shows the preview. */
function CoordinatesForm(props: { onPlace: (place: Location) => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<'format' | 'range' | 'resolve' | null>(null);

  async function submit(event: Event) {
    event.preventDefault();
    const coordinates = parseCoordinates(text);
    if (typeof coordinates === 'string') {
      setError(coordinates);
      return;
    }
    try {
      const place = await placeAt(coordinates, name);
      setError(null);
      props.onPlace(place);
    } catch {
      setError('resolve');
    }
  }

  return (
    <form class="coords-form" onSubmit={(event) => void submit(event)} noValidate>
      <input
        class="search-input"
        type="text"
        inputMode="text"
        autoComplete="off"
        spellcheck={false}
        aria-label={t('places.coords.label')}
        aria-invalid={error === 'format' || error === 'range'}
        aria-describedby="coords-hint"
        placeholder={t('places.coords.placeholder')}
        value={text}
        onInput={(event) => setText(event.currentTarget.value)}
      />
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
      {error ? (
        <p class="muted coords-error" id="coords-hint" role="alert">
          {t(`places.coords.error.${error}`)}
        </p>
      ) : (
        <p class="muted" id="coords-hint">
          {t('places.coords.hint')}
        </p>
      )}
      <div class="welcome-actions">
        <button class="btn btn-secondary" type="submit">
          {t('places.coords.show')}
        </button>
      </div>
    </form>
  );
}

/** Preview of a picked place with the actions "Use" and "Add to favorites" (with the near-duplicate notice). */
function Preview(props: { place: Location; onDone: () => void }) {
  const t = useT();
  const language = useLanguage();
  const { place } = props;
  const [duplicate, setDuplicate] = useState<Location | null>(null);
  const card = useRef<HTMLElement>(null);

  // On a narrow screen the preview appears below the fold: bring it into view so the choice is noticed.
  useEffect(() => {
    card.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, []);

  function add(force: boolean) {
    const near = favoritesStore.findNear(place);
    if (near && !force) {
      setDuplicate(near);
      return;
    }
    favoritesStore.add(place);
    props.onDone();
  }

  return (
    <section class="card preview" ref={card} aria-label={t('places.preview')}>
      <h2>{formatPlaceTitle(place, language, t)}</h2>
      <p class="setting-hint">{formatCoordinates(place, language)}</p>
      {place.elevation !== undefined && (
        <p class="setting-hint">{`${t('places.elevation')}: ${formatElevation(place.elevation)}`}</p>
      )}
      <p class="setting-hint">{`${t('places.timezone')}: ${place.timezone}`}</p>
      {duplicate && (
        <p class="notice" role="status">
          {t('places.duplicate').replace('{name}', formatPlaceTitle(duplicate, language, t))}
        </p>
      )}
      <div class="welcome-actions">
        {duplicate ? (
          <>
            <button class="btn btn-primary" onClick={() => add(true)}>
              {t('places.addAnyway')}
            </button>
            <button class="btn btn-secondary" onClick={() => setDuplicate(null)}>
              {t('places.cancel')}
            </button>
          </>
        ) : (
          <>
            <button class="btn btn-primary" onClick={() => choosePlace(place)}>
              {t('places.use')}
            </button>
            <button class="btn btn-secondary" onClick={() => add(false)}>
              {t('places.add')}
            </button>
            <button class="btn btn-secondary" onClick={() => showOnMap(place)}>
              {t('places.showOnMap')}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** Places tab: the current place, search (offline, then online on request), coordinates entry, preview and the favorites list. */
export default function PlacesTab() {
  const t = useT();
  const language = useLanguage();
  const favorites = useFavorites();
  const { location, gps } = useLocationState();
  const [preview, setPreview] = useState<Location | null>(null);

  return (
    <div class="places">
      <h1 class="title">{t('tab.places')}</h1>
      {location && <p class="subtitle place-detail">{formatPlaceLine(location, language, t)}</p>}

      <section class="card">
        <h2>{t('places.current')}</h2>
        <div class="welcome-actions">
          <button class="btn btn-primary" disabled={gps === 'locating'} onClick={() => locationStore.startGps()}>
            {gps === 'locating' ? t('welcome.locating') : t('welcome.useLocation')}
          </button>
        </div>
        {gps === 'denied' && <p class="muted">{t('denied.body')}</p>}
        {(gps === 'unavailable' || gps === 'error') && <p class="muted">{t('unavailable.body')}</p>}
      </section>

      <section class="card">
        <h2>{t('places.search')}</h2>
        <CitySearch
          autoFocus={false}
          onPick={(city) => setPreview(cityPlace(city))}
          whenEmpty={(query) => (
            <OnlineSearch key={query} query={query} language={language} t={t} onPick={setPreview} />
          )}
        />
      </section>

      <section class="card">
        <h2>{t('places.coords.title')}</h2>
        <CoordinatesForm onPlace={setPreview} />
      </section>

      {preview && (
        <Preview key={`${preview.latitude},${preview.longitude}`} place={preview} onDone={() => setPreview(null)} />
      )}

      <section class="card">
        <h2>{t('places.favorites')}</h2>
        {favorites.length === 0 ? (
          <p class="muted">{t('places.empty')}</p>
        ) : (
          <ul class="search-results favorites">
            {favorites.map((place, i) => (
              <li key={`${i}-${place.latitude},${place.longitude}`}>
                <button class="search-result" onClick={() => choosePlace(place)}>
                  <span class="search-name">{formatPlaceTitle(place, language, t)}</span>
                  <span class="search-detail">{formatCoordinates(place, language)}</span>
                </button>
                <button
                  class="icon-btn"
                  aria-label={t('places.remove').replace('{name}', formatPlaceTitle(place, language, t))}
                  onClick={() => favoritesStore.remove(i)}
                >
                  {icons.close}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
