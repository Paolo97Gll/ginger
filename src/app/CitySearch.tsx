import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

import type { City } from '../data/cities/cities';
import { useLanguage, useT } from '../i18n';
import { cityName, searchCities } from './cities';

/**
 * Minimal offline city search: input and result list; tapping a result calls `onPick`. `whenEmpty`, if given, renders
 * extra content (for the typed text) under the "no city found" message; `autoFocus` defaults to true.
 */
export function CitySearch(props: {
  onPick: (city: City) => void;
  whenEmpty?: (query: string) => ComponentChildren;
  autoFocus?: boolean;
}) {
  const t = useT();
  const language = useLanguage();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<City[] | null>(null);
  const request = useRef(0);

  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setResults(null);
      return;
    }
    const id = ++request.current;
    searchCities(text)
      .then((found) => id === request.current && setResults(found))
      .catch(() => id === request.current && setResults([]));
  }, [query]);

  return (
    <div class="city-search">
      <input
        class="search-input"
        type="search"
        autoFocus={props.autoFocus ?? true}
        autoComplete="off"
        autoCapitalize="words"
        spellcheck={false}
        aria-label={t('search.label')}
        placeholder={t('search.placeholder')}
        value={query}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
      {results && results.length === 0 && <p class="muted search-empty">{t('search.none')}</p>}
      {results && results.length === 0 && props.whenEmpty?.(query.trim())}
      {results && results.length > 0 && (
        <ul class="search-results">
          {results.map((city) => (
            <li key={city.id}>
              <button class="search-result" onClick={() => props.onPick(city)}>
                <span class="search-name">{cityName(city, language)}</span>
                <span class="search-detail">{[city.admin1, city.country].filter(Boolean).join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
