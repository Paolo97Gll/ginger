// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { favoritesStore } from '../../src/app/favorites';
import { searchOnline } from '../../src/app/geocoding';
import { locationStore } from '../../src/app/location';
import PlacesTab from '../../src/app/PlacesTab';
import type { City } from '../../src/data/cities/cities';
import { I18nProvider } from '../../src/i18n';

const milan = {
  id: 1,
  name: 'Milan',
  asciiName: 'Milan',
  nameIt: 'Milano',
  country: 'IT',
  admin1: 'Lombardy',
  lat: 45.4642,
  lon: 9.19,
  elevation: 122,
  timezone: 'Europe/Rome',
} as City;

vi.mock('../../src/app/cities', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/app/cities')>()),
  searchCities: vi.fn(async (query: string): Promise<City[]> => (query.startsWith('mil') ? [milan] : [])),
  nearestCity: vi.fn(async (): Promise<null> => null),
}));
vi.mock('../../src/app/geocoding', () => ({
  searchOnline: vi.fn(async () => [
    {
      place: {
        name: 'Malnate',
        latitude: 45.8,
        longitude: 8.89,
        elevation: 332,
        timezone: 'Europe/Rome',
        source: 'city',
      },
      detail: 'Lombardy, Italy',
    },
  ]),
}));

const host = document.createElement('div');
document.body.append(host);

/** `set` is protected: tests drive the GPS state directly. */
const setLocation = (state: typeof locationStore.state) =>
  (locationStore as unknown as { set(next: typeof locationStore.state): void }).set(state);

const buttons = () => [...host.querySelectorAll('button')];
const button = (text: string) => buttons().find((b) => b.textContent === text) as HTMLButtonElement;
const type = async (input: HTMLInputElement, value: string) =>
  act(async () => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeEach(async () => {
  for (let i = favoritesStore.state.length - 1; i >= 0; i--) favoritesStore.remove(i);
  location.hash = '#places';
  await act(() =>
    render(
      <I18nProvider language="en">
        <PlacesTab />
      </I18nProvider>,
      host,
    ),
  );
});
afterEach(() => act(() => render(null, host)));

describe('Places tab', () => {
  it('shows the empty state of the favorites', () => {
    expect(host.textContent).toContain('No favorites yet');
  });

  it('shows the current place under the title, as Today does', () => {
    act(() => setLocation({ gps: 'active', location: locationOf(milan) }));
    expect(host.querySelector('.title + .place-detail').textContent).toBe('Milan');
    act(() => setLocation({ gps: 'active', location: null }));
    expect(host.querySelector('.place-detail')).toBeNull();
  });

  it('says when the favorites cannot be saved', () => {
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    act(() => favoritesStore.add({ ...locationOf(milan) }));
    expect(host.querySelector('.notice[role="status"]')?.textContent).toContain('could not be saved');
    setItem.mockRestore();
    act(() => favoritesStore.remove(0));
    expect(host.querySelector('.notice')).toBeNull();
  });

  it('previews a search result, adds it to the favorites, then removes it', async () => {
    const search = host.querySelector('input[type=search]') as HTMLInputElement;
    await type(search, 'mil');
    await vi.waitFor(() => expect(host.querySelector('.search-result')).not.toBeNull());
    act(() => (host.querySelector('.search-result') as HTMLButtonElement).click());
    const preview = host.querySelector('.preview');
    expect(preview.textContent).toContain('Milan');
    expect(preview.textContent).toContain('122 m');
    expect(preview.textContent).toContain('Europe/Rome');
    act(() => button('Add to favorites').click());
    expect(favoritesStore.state).toHaveLength(1);
    expect(host.querySelector('.preview')).toBeNull();
    const remove = host.querySelector('button[aria-label="Remove Milan from favorites"]') as HTMLButtonElement;
    act(() => remove.click());
    expect(favoritesStore.state).toHaveLength(0);
  });

  it('scrolls the preview into view when it appears', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const search = host.querySelector('input[type=search]') as HTMLInputElement;
    await type(search, 'mil');
    await vi.waitFor(() => expect(host.querySelector('.search-result')).not.toBeNull());
    act(() => (host.querySelector('.search-result') as HTMLButtonElement).click());
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(host.querySelector('.preview'));
  });

  it('uses a favorite and goes to Today', async () => {
    act(() => favoritesStore.add({ ...locationOf(milan) }));
    act(() => (host.querySelector('.favorites .search-result') as HTMLButtonElement).click());
    expect(locationStore.state.location).toMatchObject({ name: 'Milan' });
    expect(location.hash).toBe('#today');
  });

  it('asks before adding a near duplicate', async () => {
    favoritesStore.add(locationOf(milan));
    const search = host.querySelector('input[type=search]') as HTMLInputElement;
    await type(search, 'mil');
    await vi.waitFor(() => expect(host.querySelector('.search-results:not(.favorites) .search-result')).not.toBeNull());
    act(() => (host.querySelector('.search-results:not(.favorites) .search-result') as HTMLButtonElement).click());
    act(() => button('Add to favorites').click());
    expect(favoritesStore.state).toHaveLength(1);
    expect(host.querySelector('.preview [role=status]')).not.toBeNull();
    act(() => button('Cancel').click());
    expect(button('Confirm')).toBeDefined();
    act(() => button('Add to favorites').click());
    act(() => button('Add anyway').click());
    expect(favoritesStore.state).toHaveLength(2);
  });

  it('searches online only on tap, after an empty offline search', async () => {
    const search = host.querySelector('input[type=search]') as HTMLInputElement;
    await type(search, 'malnate');
    await vi.waitFor(() => expect(button('Search online')).toBeDefined());
    expect(host.textContent).toContain('sent to Open-Meteo');
    expect(searchOnline).not.toHaveBeenCalled();
    await act(async () => button('Search online').click());
    await vi.waitFor(() => expect(host.textContent).toContain('Lombardy, Italy'));
    expect(searchOnline).toHaveBeenCalledWith('malnate', 'en');
    act(() => (host.querySelector('.search-results .search-result') as HTMLButtonElement).click());
    expect(host.querySelector('.preview').textContent).toContain('Malnate');
  });

  it('validates typed coordinates and previews a valid point', async () => {
    const [coords, name] = [...host.querySelectorAll<HTMLInputElement>('.coords-form input')];
    await type(coords, '95, 10');
    await act(async () => button('Show place').click());
    expect(host.querySelector('.coords-error').textContent).toContain('between -90 and 90');
    await type(coords, 'abc');
    await act(async () => button('Show place').click());
    expect(host.querySelector('.coords-error').textContent).toContain('two decimal numbers');
    await type(coords, '45.8; 8.89');
    await type(name, 'Spot');
    await act(async () => button('Show place').click());
    await vi.waitFor(() => expect(host.querySelector('.preview')).not.toBeNull());
    expect(host.querySelector('.coords-error')).toBeNull();
    expect(host.querySelector('.preview').textContent).toContain('Spot');
    expect(host.querySelector('.preview').textContent).toContain('Europe/Rome');
    act(() => button('Confirm').click());
    expect(locationStore.state.location).toMatchObject({ name: 'Spot', latitude: 45.8, source: 'city' });
  });
});

function locationOf(city: City) {
  return {
    name: city.name,
    latitude: city.lat,
    longitude: city.lon,
    elevation: city.elevation,
    timezone: city.timezone,
    source: 'city' as const,
  };
}

describe('current position', () => {
  it('comes before the search card and shows the GPS states', async () => {
    const cards = [...host.querySelectorAll('section.card')];
    expect(cards[0].textContent).toContain('Current position');
    expect(cards[0].contains(button('Use my location'))).toBe(true);
    expect(cards[1].textContent).toContain('Search a place');

    const start = vi.spyOn(locationStore, 'startGps').mockImplementation(() => {});
    await act(() => button('Use my location').click());
    expect(start).toHaveBeenCalled();
    start.mockRestore();

    for (const gps of ['locating', 'denied', 'unavailable'] as const) {
      await act(() => setLocation({ ...locationStore.state, gps }));
      if (gps === 'locating') expect(button('Locating…').disabled).toBe(true);
      if (gps === 'denied') expect(host.textContent).toContain('Allow location access for Ginger');
      if (gps === 'unavailable') expect(host.textContent).toContain('could not provide a position');
    }
    await act(() => setLocation({ ...locationStore.state, gps: 'off' }));
  });
});
