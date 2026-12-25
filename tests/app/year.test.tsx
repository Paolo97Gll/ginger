// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { explorationStore } from '../../src/app/exploration';
import { cityPlace, locationStore } from '../../src/app/location';
import { parseHash } from '../../src/app/nav';
import { TodayTab } from '../../src/app/TodayTab';
import YearView from '../../src/app/YearView';
import type { City } from '../../src/data/cities/cities';
import { I18nProvider } from '../../src/i18n';

const milan = {
  id: 1,
  name: 'Milan',
  asciiName: 'Milan',
  nameIt: null,
  country: 'IT',
  admin1: '',
  lat: 45.4642,
  lon: 9.19,
  elevation: 10,
  timezone: 'Europe/Rome',
  population: 1,
} as City;

let container: HTMLElement;

async function show(detail: 'year' | undefined) {
  await act(async () => {
    render(
      <I18nProvider language="en">
        <TodayTab detail={detail} />
      </I18nProvider>,
      container,
    );
    await vi.dynamicImportSettled();
  });
}
/** Mounts the year view alone, starting at the given year. */
async function showYear(year: number) {
  await act(async () => {
    render(
      <I18nProvider language="en">
        <YearView location={cityPlace(milan)} initialYear={year} north="true" />
      </I18nProvider>,
      container,
    );
  });
}
const q = (selector: string) => container.querySelector(selector) as HTMLElement;
const click = (element: Element) => act(() => void element.dispatchEvent(new MouseEvent('click', { bubbles: true })));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.parse('2026-12-20T12:00:00Z'));
  container = document.createElement('div');
  document.body.append(container);
  act(() => locationStore.selectCity(milan));
});
afterEach(() => {
  act(() => render(null, container));
  explorationStore.leave();
  container.remove();
  vi.useRealTimers();
});

describe('year view', () => {
  it('parses the route', () => {
    expect(parseHash('#today/year')).toEqual({ tab: 'today', detail: 'year' });
  });

  it('has a Day | Year selector with the day selected by default', async () => {
    await show(undefined);
    const radios = [...container.querySelectorAll('.view-pick [role=radio]')];
    expect(radios.map((r) => r.textContent)).toEqual(['Day', 'Year']);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(container.querySelector('.year-view')).toBeNull();
  });

  it('shows the seasons of the current year with Past on finished events and a countdown on the others', async () => {
    await show('year');
    expect(container.querySelector('.view-pick [aria-checked=true]').textContent).toBe('Year');
    expect(q('.year-view .date-label').textContent).toBe('2026');
    expect(q('.year-view h2').textContent).toBe('Seasons');
    const rows = [...container.querySelectorAll('.year-body .year-col:first-child .card:first-child .wd-row')];
    expect(rows.map((r) => r.querySelector('.wd-label > span').firstChild.textContent)).toEqual([
      'Spring equinox',
      'Summer solstice',
      'Autumn equinox',
      'Winter solstice',
    ]);
    // 21 December 2026 is the winter solstice, in the Milan zone, about a day away.
    expect(rows[3].textContent).toContain('21 Dec 2026');
    expect(rows[3].textContent).toMatch(/in 1 d \d+ h/);
    for (const row of rows.slice(0, 3)) expect(row.textContent).toContain('Past');
    expect(rows[3].textContent).not.toContain('Past');
    // Date and time are both in the data font.
    const mono = [...rows[3].querySelectorAll('.wd-value .wheel-mono')];
    expect(mono).toHaveLength(2);
    expect(mono[0].textContent).toBe('21 Dec 2026');
    expect(mono[1].textContent).toMatch(/^\d{2}:\d{2}$/);
  });

  it('has a neutral box at the current year and an exploring one elsewhere, with a reset button', async () => {
    await show('year');
    const reset = () => q('.year-view [aria-label="Back to now"]') as HTMLButtonElement;
    expect(container.querySelector('.year-view .when-exploring')).toBeNull();
    expect(q('.year-view .when-state').textContent).toBe('Exploring');
    expect(reset().disabled).toBe(true);
    click(q('[aria-label="Next year"]'));
    expect(container.querySelector('.year-view .when-exploring')).not.toBeNull();
    expect(reset().disabled).toBe(false);
    click(reset());
    expect(q('.year-view .date-label').textContent).toBe('2026');
    expect(container.querySelector('.year-view .when-exploring')).toBeNull();
    expect(reset().disabled).toBe(true);
  });

  it('marks every event of a past year as past and gives a countdown to every event of a future one', async () => {
    await show('year');
    click(q('[aria-label="Previous year"]'));
    expect(q('.year-view .date-label').textContent).toBe('2025');
    const notes = () =>
      [...container.querySelectorAll('.year-col:first-child .card:first-child .wd-row .wd-value > .wd-hint')].map(
        (n) => n.textContent,
      );
    expect(notes()).toEqual(['Past', 'Past', 'Past', 'Past']);
    click(q('[aria-label="Next year"]'));
    click(q('[aria-label="Next year"]'));
    expect(q('.year-view .date-label').textContent).toBe('2027');
    const future = notes();
    expect(future).toHaveLength(4);
    // Beyond 100 days only days are shown.
    for (const note of future) expect(note).toMatch(/^in \d+ d( \d+ h)?$|^in \d+\u00a0d$/);
    expect(future[3]).toMatch(/^in 3\d\d\u00a0d$/);
  });

  it('steps the year and stops at the limits', async () => {
    await showYear(1901);
    click(q('[aria-label="Previous year"]'));
    click(q('[aria-label="Previous year"]'));
    expect(q('.year-view .date-label').textContent).toBe('1900');
    expect((q('[aria-label="Previous year"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('uses the frozen instant of an exploration', async () => {
    const instant = Date.parse('2026-07-01T00:00:00Z');
    await act(async () => {
      render(
        <I18nProvider language="en">
          <YearView location={cityPlace(milan)} initialYear={2026} instant={instant} north="true" />
        </I18nProvider>,
        container,
      );
    });
    const notes = [...container.querySelectorAll('.wd-row .wd-value > .wd-hint')].map((n) => n.textContent);
    expect(notes.slice(0, 2)).toEqual(['Past', 'Past']);
    expect(notes[2]).toMatch(/^in 8\d d \d+ h$/);
    expect(notes[3]).toBe('in 173\u00a0d');
  });

  it('shows only dates, marked approximate, after 2100', async () => {
    await showYear(2101);
    expect(q('.year-view .date-label').textContent).toBe('2101');
    const value = container.querySelector('.wd-row .wd-value');
    expect(value.querySelector('.wheel-mono')).not.toBeNull();
    expect(value.querySelectorAll('.wheel-mono')).toHaveLength(1);
    expect(value.querySelector('.wd-hint').textContent).toBe('approximate');
  });
});

describe('yearly trend card', () => {
  const pointer = (type: string, clientX: number) => {
    const event = new MouseEvent(type, { bubbles: true, clientX }) as unknown as PointerEvent;
    return act(() => void q('.trend-svg').dispatchEvent(event));
  };

  it('has the two charts, a legend and the reading of the shown day', async () => {
    await show('year');
    const cards = [...container.querySelectorAll('.year-body .card')];
    expect(cards).toHaveLength(5);
    expect(cards.map((c) => c.querySelector('h2').textContent)).toEqual([
      'Seasons',
      "Earth's orbit",
      'Year extremes',
      'Yearly trend',
      'Bright nights and dark days',
    ]);
    expect(container.querySelectorAll('.year-body > .year-col')).toHaveLength(2);
    expect(container.querySelectorAll('.trend-svg')).toHaveLength(4);
    expect(container.querySelectorAll('.trend-svg[role=img]')).toHaveLength(4);
    expect(container.querySelectorAll('.trend-line')).toHaveLength(7);
    // Day shares the colour of the sunrise and night the one of the sunset.
    expect(container.querySelectorAll('.trend-line.wheel-stroke-golden')).toHaveLength(3);
    expect(container.querySelectorAll('.trend-line.wheel-stroke-blue')).toHaveLength(3);
    expect(q('.year-body dl[aria-live=polite]').textContent).toMatch(/Day length\d+h \d{2}mNight length\d+h \d{2}m/);
    // Two charts of the trend and the months one, all with the marker of the shown day.
    expect(container.querySelectorAll('.trend-cursor')).toHaveLength(4);
    expect(q('.year-body dl[aria-live=polite]').textContent).toContain('20 Dec 2026');
    expect(container.textContent).not.toContain('Midnight sun:');
    expect(container.textContent).not.toContain('Polar night:');
  });

  it('moves the marker to the picked day and drops it in a year that does not hold the shown day', async () => {
    await show('year');
    const reading = () => q('.year-body dl[aria-live=polite]').textContent;
    q('.trend-svg').getBoundingClientRect = () => ({ left: 0, width: 320 }) as DOMRect;
    pointer('pointerdown', 0);
    expect(reading()).toContain('1 Jan 2026');
    click(q('[aria-label="Next year"]'));
    expect(container.querySelectorAll('.trend-cursor')).toHaveLength(0);
    click(q('[aria-label="Previous year"]'));
    expect(reading()).toContain('20 Dec 2026');
  });

  it('shows full day and night lengths at a polar place instead of dashes', async () => {
    act(() => locationStore.selectCity({ ...milan, lat: 69.65, lon: 18.96, timezone: 'Europe/Oslo' } as City));
    await show('year');
    // Midnight sun: the reading of a day in June has 24 h of day and 0 of night.
    q('.trend-svg').getBoundingClientRect = () => ({ left: 0, width: 365 }) as DOMRect;
    act(() => void q('.trend-svg').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 170 })));
    const reading = q('.year-body dl[aria-live=polite]').textContent;
    expect(reading).toContain('Day length24h 00m');
    expect(reading).toContain('Night length0h 00m');
    expect(container.textContent).not.toMatch(/Midnight sun: \d+/);
  });
});

describe('year extremes and months cards', () => {
  const card = (title: string) =>
    [...container.querySelectorAll('.year-body .card')].find((c) => c.querySelector('h2').textContent === title);

  it('lists the extreme days with date and value in the data font', async () => {
    await show('year');
    const rows = [...card('Year extremes').querySelectorAll('.wd-row')];
    expect(rows.map((r) => r.querySelector('.wd-label').textContent)).toEqual([
      'Longest day',
      'Shortest day',
      'Longest night',
      'Shortest night',
      'Earliest sunrise',
      'Latest sunrise',
      'Earliest sunset',
      'Latest sunset',
      'Highest Sun at noon',
      'Lowest Sun at noon',
    ]);
    // One run of text in the data font; it wraps only between the date and the value.
    for (const row of rows) expect(row.querySelectorAll('.wd-value .wheel-mono')).toHaveLength(1);
    const text = (i: number) => rows[i].querySelector('.wd-value .wheel-mono').textContent;
    expect(text(0)).toMatch(/^(20|21|22)\u00a0Jun\u00a0 15h\u00a04\d\u00a0?m$/);
    expect(text(8)).toMatch(/\u00a0 \+6\d\.\d\u00b0$/);
    expect(text(9)).toMatch(/\u00a0 \+2\d\.\d\u00b0$/);
  });
});

describe('year extremes at special places', () => {
  const card = () =>
    [...container.querySelectorAll('.year-body .card')].find(
      (c) => c.querySelector('h2').textContent === 'Year extremes',
    );
  const rowsOf = () =>
    Object.fromEntries(
      [...card().querySelectorAll('.wd-row')].map((r) => [
        r.querySelector('.wd-label').textContent,
        [...r.querySelectorAll('.wd-value .wheel-mono')].map((m) => m.textContent.replace(/\u00a0/g, ' ')),
      ]),
    );
  const at = async (lat: number, lon: number, timezone: string) => {
    act(() => locationStore.selectCity({ ...milan, lat, lon, timezone } as City));
    await show('year');
  };

  it('never says there are no extremes and lists the periods of 24 h and 0 h at Tromso', async () => {
    await at(69.65, 18.96, 'Europe/Oslo');
    expect(card().textContent).not.toContain('no extremes');
    const rows = rowsOf();
    expect(rows['Longest day']).toHaveLength(1);
    expect(rows['Longest day'][0]).toMatch(/^\d+ May \u2013 \d+ Jul {2}24h 00m$/);
    expect(rows['Shortest night'][0]).toMatch(/ \u2013 .* {2}0h 00m$/);
    // The polar night straddles the new year: two stretches, the value after the last.
    expect(rows['Shortest day']).toHaveLength(2);
    expect(rows['Shortest day'][0]).toMatch(/^1 Jan \u2013 /);
    expect(rows['Shortest day'][1]).toMatch(/ \u2013 31 Dec {2}0h 00m$/);
    expect(rows['Earliest sunrise']).toHaveLength(1);
    expect(rows['Highest Sun at noon']).toHaveLength(1);
  });

  it('has one Sunrise and one Sunset row, the periods and the noon elevations at the North Pole', async () => {
    await at(89.9, 0, 'UTC');
    expect(card().textContent).not.toContain('no extremes');
    const rows = rowsOf();
    expect(Object.keys(rows)).toEqual([
      'Longest day',
      'Shortest day',
      'Longest night',
      'Shortest night',
      'Sunrise',
      'Sunset',
      'Highest Sun at noon',
      'Lowest Sun at noon',
    ]);
    expect(rows['Sunrise'][0]).toMatch(/^\d+ Mar {2}\d{2}:\d{2}$/);
    expect(rows['Longest day'][0]).toMatch(/ \u2013 .* {2}24h 00m$/);
  });

  it('has periods straddling the new year at the South Pole', async () => {
    await at(-89.9, 0, 'UTC');
    const rows = rowsOf();
    expect(rows['Longest day']).toHaveLength(2);
    expect(rows['Longest day'][0]).toMatch(/^1 Jan \u2013 /);
    expect(rows['Longest day'][1]).toMatch(/ \u2013 31 Dec {2}24h 00m$/);
    expect(rows['Shortest day']).toHaveLength(1);
    expect(rows['Sunrise'][0]).toMatch(/^\d+ Sep\w* {2}\d{2}:\d{2}$/);
  });
});

describe('noon and direction charts', () => {
  const azimuthOf = (label: string) => {
    const row = [...container.querySelectorAll('.year-body dl[aria-live=polite] .wd-row')].find(
      (r) => r.querySelector('.wd-label').textContent === label,
    );
    return Number(/Azimuth (\d+)\u00b0/.exec(row.querySelector('.wd-value .wd-hint').textContent)[1]);
  };
  const render4 = async (north: 'true' | 'magnetic', declination?: number) => {
    await act(async () => {
      render(
        <I18nProvider language="en">
          <YearView
            location={cityPlace(milan)}
            initialYear={2026}
            instant={Date.parse('2026-06-21T10:00:00Z')}
            north={north}
            declination={declination}
          />
        </I18nProvider>,
        container,
      );
    });
  };

  it('has the noon and direction charts and reads the noon and the azimuths of the day', async () => {
    await render4('true');
    expect(container.querySelectorAll('.year-body .trend-svg')).toHaveLength(4);
    expect(container.textContent).toContain('Solar noon (local time)');
    expect(container.textContent).toContain('Sunrise and sunset direction (true north)');
    const reading = q('.year-body dl[aria-live=polite]').textContent;
    expect(reading).toMatch(/Solar noon13:\d{2}/);
    expect(azimuthOf('Sunrise')).toBeGreaterThan(53);
    expect(azimuthOf('Sunrise')).toBeLessThan(56);
    expect(azimuthOf('Sunset')).toBeGreaterThan(304);
    expect(azimuthOf('Sunset')).toBeLessThan(307);
  });

  it('shifts the directions by the declination with magnetic north', async () => {
    await render4('true');
    const trueRise = azimuthOf('Sunrise');
    act(() => render(null, container));
    await render4('magnetic', 10);
    expect(container.textContent).toContain('(magnetic north)');
    expect(Math.abs(trueRise - 10 - azimuthOf('Sunrise'))).toBeLessThanOrEqual(1);
  });
});

describe('orbit card', () => {
  const rows = () => [...container.querySelectorAll('.year-body .card')[1].querySelectorAll('.wd-row')];

  it('shows perihelion and aphelion of the current year with distance, date, time and a countdown', async () => {
    await show('year');
    expect(
      container.querySelectorAll('.year-body .year-col:first-child .card')[1].querySelector('h2').textContent,
    ).toBe("Earth's orbit");
    const [perihelion, aphelion] = rows();
    expect(perihelion.querySelector('.wd-label').textContent).toContain('Perihelion');
    expect(perihelion.querySelector('.wd-label').textContent).toContain('147.1 million km \u00b7 0.983 AU');
    expect(aphelion.querySelector('.wd-label').textContent).toContain('152.1 million km \u00b7 1.017 AU');
    const mono = [...perihelion.querySelectorAll('.wd-value .wheel-mono')];
    expect(mono[0].textContent).toBe('3 Jan 2026');
    // An interval of four hours (the instant is uncertain by two), with the reliability note above the list.
    expect(mono[1].textContent).toMatch(/^\d{2}:\d{2} \u2013 \d{2}:\d{2}$/);
    expect(container.querySelectorAll('.year-body .card')[1].querySelector('.wd-note').textContent).toContain(
      '\u00b12 hours',
    );
    // 20 December 2026 is past both events of the year.
    expect(perihelion.querySelector('.wd-value > .wd-hint').textContent).toBe('Past');
    expect(aphelion.querySelector('.wd-value > .wd-hint').textContent).toBe('Past');
  });

  it('counts down to the events of a future year and marks those of a past one', async () => {
    await show('year');
    click(q('[aria-label="Next year"]'));
    expect(rows().map((r) => r.querySelector('.wd-value > .wd-hint').textContent)).toEqual([
      expect.stringMatching(/^in \d+(\u00a0| )?d/),
      expect.stringMatching(/^in \d+(\u00a0| )?d/),
    ]);
    click(q('[aria-label="Previous year"]'));
    click(q('[aria-label="Previous year"]'));
    expect(rows().map((r) => r.querySelector('.wd-value > .wd-hint').textContent)).toEqual(['Past', 'Past']);
  });

  it('shows only the date beyond 2100', async () => {
    await act(async () => {
      render(
        <I18nProvider language="en">
          <YearView location={cityPlace(milan)} initialYear={2150} north="true" />
        </I18nProvider>,
        container,
      );
    });
    for (const row of rows()) {
      expect(row.querySelectorAll('.wd-value .wheel-mono')).toHaveLength(1);
      expect(row.textContent).toContain('approximate');
    }
    expect(container.querySelectorAll('.year-body .card')[1].querySelector('.wd-note')).toBeNull();
  });
});

describe('bright nights and dark days card', () => {
  const nights = () => container.querySelectorAll('.year-body .card')[4];
  const at = async (lat: number, lon: number, timezone: string) => {
    act(() => locationStore.selectCity({ ...milan, lat, lon, timezone } as City));
    await show('year');
  };

  it('has only the note at a mid latitude', async () => {
    await show('year');
    expect(nights().querySelector('h2').textContent).toBe('Bright nights and dark days');
    expect(nights().querySelectorAll('.wd-row')).toHaveLength(0);
    expect(nights().textContent).toContain('At this latitude neither the nights nor the days reach these limits.');
  });

  it('lists the thresholds and periods at a polar place', async () => {
    await at(69.65, 18.96, 'Europe/Oslo');
    const rows = [...nights().querySelectorAll('.wd-row')];
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].textContent).toContain('Sun always above \u22126\u00b0 (at midnight)');
    expect(rows[0].querySelector('.wd-value .wheel-mono').textContent).toMatch(/^\d+\u00a0d$/);
    expect(rows[0].querySelector('.wd-value').textContent).toMatch(/ \u2013 /);
    expect(nights().textContent).not.toContain('at noon');
  });

  it('lists the bright nights first and the dark days after at the North Pole', async () => {
    await at(89.9, 0, 'UTC');
    const labels = [...nights().querySelectorAll('.wd-row .wd-label > span')].map((l) => l.firstChild.textContent);
    expect(labels).toEqual([
      'Sun always above \u22126\u00b0 (at midnight)',
      'Sun always above \u221212\u00b0 (at midnight)',
      'Sun always above \u221218\u00b0 (at midnight)',
      'Sun always below \u22126\u00b0 (at noon)',
      'Sun always below \u221212\u00b0 (at noon)',
      'Sun always below \u221218\u00b0 (at noon)',
    ]);
  });

  it('works at the South Pole too', async () => {
    await at(-89.9, 0, 'UTC');
    expect(nights().querySelectorAll('.wd-row')).toHaveLength(6);
  });
});
