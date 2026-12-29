// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { searchCities } from '../../src/app/cities';
import { clock } from '../../src/app/clock';
import { locationStore } from '../../src/app/location';
import { offlineStore } from '../../src/app/offline';
import { eventsFor } from '../../src/app/today';
import { TodayTab } from '../../src/app/TodayTab';
import type { City } from '../../src/data/cities/cities';
import { formatTime } from '../../src/format';
import { I18nProvider, type Language } from '../../src/i18n';

vi.mock('../../src/wheel/SolarWheel', () => ({ SolarWheel: (): null => null }));
vi.mock('../../src/app/cities', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/app/cities')>()),
  searchCities: vi.fn(async (): Promise<City[]> => [milan]),
}));

const city = (over: Partial<City>): City =>
  ({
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
    population: 1_000_000,
    ...over,
  }) as City;
const milan = city({});
const tromso = city({
  id: 2,
  name: 'Tromsø',
  nameIt: null,
  lat: 69.6496,
  lon: 18.956,
  timezone: 'Europe/Oslo',
  elevation: 10,
});
const longName = 'Midnight-sun viewpoint above Kvaløya fjord, west of Tromsø, Norway';

let container: HTMLElement;

/** Puts a place with any source in the store (the store only exposes `set` to itself). */
const setLocation = (state: unknown) => (locationStore as unknown as { set(state: unknown): void }).set(state);

function mount(language: Language = 'en') {
  act(() => {
    render(
      <I18nProvider language={language}>
        <TodayTab />
      </I18nProvider>,
      container,
    );
  });
}

const text = () => container.textContent;

describe('first launch', () => {
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    act(() => render(null, container));
    container.remove();
    vi.unstubAllGlobals();
  });

  it('does not start the GPS on its own, only from the button', () => {
    const geolocation = { watchPosition: vi.fn(() => 1), clearWatch: vi.fn() };
    vi.stubGlobal('navigator', { geolocation, languages: ['en'] });
    mount();
    expect(locationStore.state.location).toBeNull();
    expect(text()).toContain('Where are you?');
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Use my location');
    act(() => button.click());
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
    act(() => setLocation({ location: null, gps: 'off' }));
  });

  it('shows the Italian texts', () => {
    mount('it');
    expect(text()).toContain('Usa la mia posizione');
    expect(text()).toContain('Cerca una città');
  });

  it('flags the last GPS position and retries on request', () => {
    const start = vi.spyOn(locationStore, 'startGps').mockImplementation(() => {});
    const place = { name: 'Milan', latitude: 45.46, longitude: 9.19, timezone: 'Europe/Rome', source: 'gps' };
    mount();
    act(() => setLocation({ location: place, gps: 'denied' }));
    expect(text()).toContain('Last position, near Milan');
    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Retry');
    act(() => retry.click());
    expect(start).toHaveBeenCalledTimes(1);
    act(() => setLocation({ location: place, gps: 'locating' }));
    expect(text()).toContain('Current location, near Milan');
    expect(text()).not.toContain('GPS not available');
    act(() => setLocation({ location: null, gps: 'off' }));
    start.mockRestore();
  });

  it('drops the results of a search still pending when the text is cleared', async () => {
    let answer: (found: City[]) => void;
    vi.mocked(searchCities).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    mount();
    const searchButton = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Search a city');
    act(() => searchButton.click());
    const input = container.querySelector('input');
    for (const value of ['mil', '']) {
      await act(async () => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    await act(async () => answer([milan]));
    expect(container.querySelector('.search-result')).toBeNull();
  });

  it('searches a city and selects it', async () => {
    mount();
    const searchButton = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Search a city');
    act(() => searchButton.click());
    const input = container.querySelector('input');
    await act(async () => {
      input.value = 'mil';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await vi.waitFor(() => expect(container.querySelector('.search-result')).not.toBeNull());
    const result = container.querySelector('.search-result') as HTMLButtonElement;
    expect(result.textContent).toContain('Milan');
    act(() => result.click());
    expect(locationStore.state.location).toMatchObject({ name: 'Milan', source: 'city' });
  });
});

describe('Today', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(Date.UTC(2026, 11, 18, 14, 55, 0));
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    act(() => render(null, container));
    container.remove();
    vi.useRealTimers();
  });

  it('shows the dashboard of Milan', () => {
    act(() => locationStore.selectCity(milan));
    mount();
    const day = eventsFor(
      locationStore.state.location,
      { year: 2026, month: 12, day: 18 },
      { elevationCorrection: true },
    );
    const sunrise = day.events.sunrise.kind === 'time' ? formatTime(day.events.sunrise.time, 'Europe/Rome') : '';
    expect(container.querySelector('h1').textContent).toBe('Today');
    expect(container.querySelector('.place-detail').textContent).toBe('Milan');
    expect(text()).toContain('Offline setup');
    act(() => offlineStore.markReady());
    expect(text()).toContain('Offline ready');
    expect(text()).toContain('Fri 18 Dec');
    for (const label of [
      'Elevation',
      'Azimuth',
      'Phase',
      'Solar wheel',
      'Sunrise',
      'Sunset',
      'Solar time',
      'Light left',
    ]) {
      expect(text()).toContain(label);
    }
    expect(text()).toContain(sunrise);
    // 15:55 local: golden hour, light left counts down in H:MM:SS.
    expect(container.querySelector('.cell-main.tone-gold')).not.toBeNull();
    expect(text()).toMatch(/\d:\d\d:\d\d/);
  });

  it('is live: one shared timer, seconds update, unsubscribes on unmount', () => {
    act(() => locationStore.selectCity(milan));
    mount();
    expect(clock.running).toBe(true);
    const before = text();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(text()).not.toBe(before);
    act(() => render(null, container));
    expect(clock.running).toBe(false);
  });

  it('is in Italian', () => {
    act(() => locationStore.selectCity({ ...milan }));
    mount('it');
    expect(container.querySelector('h1').textContent).toBe('Oggi');
    expect(container.querySelector('.place-detail').textContent).toBe('Milano');
    for (const label of [
      'Elevazione',
      'Azimut',
      'Fase',
      'Quadrante solare',
      'Alba',
      'Tramonto',
      'Ora solare',
      'Luce residua',
    ]) {
      expect(text()).toContain(label);
    }
    expect(text()).toContain('ven 18 dic');
  });

  it('explains the polar night with a single cell', () => {
    act(() => locationStore.selectCity(tromso));
    mount();
    expect(text()).toContain('No sunrise or sunset today. Polar night');
    expect(text()).not.toContain('No sunrise ·');
    expect(container.querySelectorAll('.cell-label').length).toBeLessThan(10);
  });

  it('titles the screen "Today" and puts the GPS place with its estimate under it', () => {
    act(() =>
      setLocation({
        gps: 'active',
        location: { name: 'Malnate', latitude: 45.8, longitude: 8.9, timezone: 'Europe/Rome', source: 'gps' },
      }),
    );
    mount();
    expect(container.querySelector('h1').textContent).toBe('Today');
    expect(container.querySelector('.place-detail').textContent).toBe('Current location, near Malnate');
    mount('it');
    expect(container.querySelector('h1').textContent).toBe('Oggi');
    expect(container.querySelector('.place-detail').textContent).toBe('Posizione attuale, vicino a Malnate');
    act(() =>
      setLocation({
        gps: 'active',
        location: { name: '', latitude: 45.8, longitude: 8.9, timezone: 'Europe/Rome', source: 'gps' },
      }),
    );
    expect(container.querySelector('.place-detail').textContent).toBe('Posizione attuale, 45,80° N, 8,90° E');
  });

  it('keeps very long place names under the title', () => {
    act(() => locationStore.selectCity(city({ name: longName })));
    mount();
    expect(container.querySelector('.place-detail').textContent).toBe(longName);
  });

  it('moves between days and back', () => {
    act(() => locationStore.selectCity(milan));
    mount();
    const click = (label: string) =>
      act(() => (container.querySelector(`[aria-label="${label}"]`) as HTMLElement).click());
    const reset = () => container.querySelector('.when-reset') as HTMLButtonElement;
    expect(reset().disabled).toBe(true);
    click('Next day');
    expect(text()).toContain('Sat 19 Dec');
    expect(reset().disabled).toBe(false);
    click('Previous day');
    expect(text()).toContain('Fri 18 Dec');
    expect(reset().disabled).toBe(true);
  });
});
