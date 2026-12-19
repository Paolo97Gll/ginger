// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { locationStore } from '../../src/app/location';
import { TodayTab } from '../../src/app/TodayTab';
import type { City } from '../../src/data/cities/cities';
import { I18nProvider, type Language } from '../../src/i18n';

vi.mock('../../src/wheel/SolarWheel', () => ({ SolarWheel: (): null => null }));

const city = (name: string, lat: number, lon: number, timezone: string) =>
  ({
    id: 1,
    name,
    asciiName: name,
    nameIt: null,
    country: 'XX',
    admin1: '',
    lat,
    lon,
    elevation: 10,
    timezone,
    population: 1,
  }) as City;
const tromso = city('Tromsø', 69.6492, 18.9553, 'Europe/Oslo');
const oslo = city('Oslo', 59.9139, 10.7522, 'Europe/Oslo');
const milan = city('Milan', 45.4642, 9.19, 'Europe/Rome');
const longyearbyen = city('Longyearbyen', 78.2232, 15.6267, 'Arctic/Longyearbyen');

let container: HTMLElement;

async function show(c: City, iso: string, language: Language) {
  act(() => render(null, container));
  vi.setSystemTime(Date.parse(iso));
  act(() => locationStore.selectCity(c));
  await act(async () => {
    render(
      <I18nProvider language={language}>
        <TodayTab detail={undefined} />
      </I18nProvider>,
      container,
    );
    await vi.dynamicImportSettled();
  });
}
const card = () =>
  container.querySelector('.magic-row')?.closest('.cell') ?? container.querySelector('.magic-empty').closest('.cell');
const rows = () => [...container.querySelectorAll('.magic-row')].map((row) => row.textContent);
const pickDate = (value: string) => {
  const input = container.querySelector('.date-pick input') as HTMLInputElement;
  act(() => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const shownDate = () => container.querySelector('.date-label').textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(() => {
  act(() => render(null, container));
  container.remove();
  vi.useRealTimers();
});

describe('Magic hours card', () => {
  it('lists the four windows of the day in chronological order, with where each one stands', async () => {
    await show(milan, '2026-05-14T16:30:00Z', 'en');
    const list = rows();
    expect(list.length).toBe(4);
    expect(list.map((row) => /Blue|Golden/.exec(row)[0] + /morning|evening/.exec(row)[0])).toEqual([
      'Bluemorning',
      'Goldenmorning',
      'Goldenevening',
      'Blueevening',
    ]);
    // 18:30 local: the morning windows are over, the evening ones still to come.
    expect(list[0]).toContain('Ended');
    expect(list[1]).toContain('Ended');
    expect(list[2]).toMatch(/in \d/);
    expect(list[3]).toMatch(/in \d/);
    expect(card().textContent).toContain('Magic hours');
    expect(card().textContent).not.toMatch(/next two/i);
  });

  it('marks the window in progress', async () => {
    await show(milan, '2026-05-14T18:30:00Z', 'en');
    expect(rows().filter((row) => row.includes('Now')).length).toBe(1);
  });

  it('is in Italian', async () => {
    await show(milan, '2026-05-14T16:30:00Z', 'it');
    expect(card().textContent).toContain('Ore magiche');
    expect(card().textContent).not.toContain('prossime');
    expect(rows()[0]).toContain('Ora blu');
    expect(rows()[0]).toContain('Terminata');
  });

  it('lists a window the Sun spends inside the band without crossing its lower limit', async () => {
    // Oslo in June: the Sun only gets down to about -6.7 degrees, so the golden hours end at -4 and the blue hour
    // that follows runs through the solar midnight (split in two, one per solar day) without ever reaching -8.
    await show(oslo, '2026-06-21T22:00:00Z', 'en');
    expect(rows().length).toBe(4);
    // Tromsø: the Sun stays between +3 and +43 degrees, golden hour around midnight and no blue hour.
    await show(tromso, '2026-06-21T22:00:00Z', 'en');
    expect(rows().length).toBe(2);
    expect(rows().every((row) => row.includes('Golden hour'))).toBe(true);
  });

  it('explains midnight sun and polar night, with the return date', async () => {
    await show(longyearbyen, '2026-06-21T22:00:00Z', 'en');
    expect(card().textContent).toMatch(/No golden or blue hour on this day: midnight sun\. Next one on/);
    expect(rows().length).toBe(0);
    await show(longyearbyen, '2026-12-21T12:00:00Z', 'en');
    expect(card().textContent).toMatch(/polar night\. Next one on/);
    await show(longyearbyen, '2026-06-21T22:00:00Z', 'it');
    expect(card().textContent).toMatch(/Nessuna ora d'oro o blu in questo giorno: sole di mezzanotte\. Prossima il/);
  });

  it('has nothing to open', async () => {
    await show(milan, '2026-05-14T16:30:00Z', 'en');
    const target = card();
    expect(target.querySelector('button, a, .chevron')).toBeNull();
    const hash = location.hash;
    act(() => {
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(location.hash).toBe(hash);
  });
});

describe('Date picker', () => {
  it('is a native date input with the supported range, labelled, showing the date of the day', async () => {
    await show(milan, '2026-05-14T10:00:00Z', 'en');
    const input = container.querySelector('.date-pick input') as HTMLInputElement;
    expect(input.type).toBe('date');
    expect(input.min).toBe('1900-01-01');
    expect(input.max).toBe('2200-12-31');
    expect(input.getAttribute('aria-label')).toBe('Choose a date');
    expect(input.value).toBe('2026-05-14');
    expect(shownDate()).toBe('Thu 14 May');
  });

  it('shows the picked date (with the year when it is not the current one) and the windows of that day', async () => {
    await show(milan, '2026-05-14T10:00:00Z', 'en');
    pickDate('2027-12-24');
    expect(shownDate()).toBe('Fri 24 Dec 2027');
    expect((container.querySelector('.date-pick input') as HTMLInputElement).value).toBe('2027-12-24');
    expect(rows().length).toBe(4);
    pickDate('2026-06-01');
    expect(shownDate()).toBe('Mon 1 Jun');
  });

  it('follows today again when today is picked', async () => {
    await show(milan, '2026-05-14T22:30:00Z', 'en');
    pickDate('2026-05-20');
    expect(shownDate()).toBe('Wed 20 May');
    pickDate('2026-05-15');
    expect(shownDate()).toBe('Fri 15 May');
    // Past midnight (local, Rome) a followed day rolls over by itself.
    vi.setSystemTime(Date.parse('2026-05-15T22:30:00Z'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(shownDate()).toBe('Sat 16 May');
  });

  it('ignores a cleared or out-of-range value', async () => {
    await show(milan, '2026-05-14T10:00:00Z', 'en');
    pickDate('');
    expect(shownDate()).toBe('Thu 14 May');
    pickDate('2500-01-01');
    expect(shownDate()).toBe('Thu 14 May');
    pickDate('1800-01-01');
    expect(shownDate()).toBe('Thu 14 May');
  });
});
