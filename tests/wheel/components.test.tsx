// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';

import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { defaultSettings, type Location } from '../../src/app/types';
import { addDays, dailyEvents } from '../../src/engine';
import { formatTime } from '../../src/format';
import { I18nProvider } from '../../src/i18n';
import { MIDNIGHT_GAP } from '../../src/wheel/geometry';
import { SolarWheel } from '../../src/wheel/SolarWheel';
import { WheelDetail } from '../../src/wheel/WheelDetail';

const milan: Location = {
  name: 'Milan',
  latitude: 45.4642,
  longitude: 9.19,
  elevation: 120,
  timezone: 'Europe/Rome',
  source: 'city',
};
const date = { year: 2026, month: 6, day: 1 };
const now = Date.UTC(2026, 5, 1, 14, 20, 0);
const host = document.createElement('div');

function mount(language: 'en' | 'it', node: preact.ComponentChildren) {
  render(<I18nProvider language={language}>{node}</I18nProvider>, host);
}

afterEach(() => render(null, host));

describe('midnight boundary', () => {
  it('is a wide gap in the ring like the separators, with the normal tick, and segments stay separate', () => {
    mount('en', <SolarWheel location={milan} date={date} now={now} options={defaultSettings} />);
    const gap = host.querySelector('.wheel-midnight');
    expect(gap).not.toBeNull();
    // Vertical at the dial centre line, spanning only the ring (r 84 to 118), 4.2 units wide.
    expect(gap.getAttribute('d')).toBe('M147.90 234.00H152.10V268.00H147.90Z');
    expect(MIDNIGHT_GAP).toBeCloseTo(1.5 * 2.8, 5);
    expect(host.querySelectorAll('.wheel-tick').length).toBe(24);
    expect([...host.querySelectorAll('.wheel-label')].map((l) => l.textContent)).toContain('00');
    // The night before and after midnight are two segments (nine in all), never one arc.
    expect(host.querySelectorAll('.wheel-seg').length).toBe(9);
  });

  it('is drawn on a full ring too', () => {
    const alert: Location = { ...milan, name: 'Alert', latitude: 85, longitude: -62, timezone: 'America/Toronto' };
    mount(
      'en',
      <SolarWheel location={alert} date={{ year: 2026, month: 12, day: 21 }} now={now} options={defaultSettings} />,
    );
    expect(host.querySelectorAll('.wheel-midnight').length).toBe(1);
  });
});

describe('inner arcs', () => {
  it('are drawn with butt ends, so adjacent arcs never overlap', () => {
    mount('en', <SolarWheel location={milan} date={date} now={now} options={defaultSettings} />);
    expect(host.querySelectorAll('.wheel-arc').length).toBeGreaterThan(0);
    const css = readFileSync('src/wheel/wheel.css', 'utf8');
    const rule = css.match(/\.wheel-arc \{[^}]*\}/)[0];
    expect(rule).toContain('stroke-linecap: butt');
  });
});

describe('SolarWheel', () => {
  it('renders the dial with a translated accessible label and the position hub', () => {
    mount('en', <SolarWheel location={milan} date={date} now={now} options={defaultSettings} />);
    const svg = host.querySelector('svg');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toMatch(
      /^24-hour solar wheel, local time 16:20, sun elevation \+\d+\.\d degrees$/,
    );
    expect(host.querySelectorAll('.wheel-seg').length).toBe(9);
    expect(host.querySelectorAll('.wheel-arc').length).toBe(4);
    expect(host.querySelectorAll('.wheel-label').length).toBe(8);
    expect(host.textContent).toContain('Elevation');
    expect(host.textContent).toContain('Outer ring');
    expect(host.textContent).toContain('Golden hour');
  });

  it('is localized and hides the magic light when disabled', () => {
    mount(
      'it',
      <SolarWheel location={milan} date={date} now={now} options={{ ...defaultSettings, showMagicLight: false }} />,
    );
    expect(host.querySelector('svg').getAttribute('aria-label')).toContain(
      'Quadrante solare a 24 ore, ora locale 16:20',
    );
    expect(host.querySelectorAll('.wheel-arc').length).toBe(0);
    expect(host.textContent).toContain('Anello esterno');
    expect(host.textContent).not.toContain('Arco interno');
    expect(host.textContent).toContain('Elevazione');
  });

  it('shows shadow, next transition and empty hubs', () => {
    const view = (hub: 'shadow' | 'transition' | 'none', at = now) =>
      mount('en', <SolarWheel location={milan} date={date} now={at} options={{ ...defaultSettings, hub }} />);
    view('shadow');
    expect(host.textContent).toContain('Shadow ÷ height');
    view('transition');
    expect(host.textContent).toMatch(/\d+:\d\d:\d\d/);
    const first = host.querySelector('.wheel-hub-value').textContent;
    view('transition', now + 5000);
    expect(host.querySelector('.wheel-hub-value').textContent).not.toBe(first);
    view('none');
    expect(host.querySelector('.wheel-hub-value')).toBeNull();
  });

  it('marks magnetic north and applies the declination', () => {
    mount(
      'en',
      <SolarWheel
        location={milan}
        date={date}
        now={now}
        options={{ ...defaultSettings, north: 'magnetic' }}
        magneticDeclination={3}
      />,
    );
    expect(host.textContent).toContain('magnetic');
  });

  it('keeps the model when only the time moves', () => {
    mount('en', <SolarWheel location={milan} date={date} now={now} options={defaultSettings} />);
    const before = host.querySelector('.wheel-seg');
    mount('en', <SolarWheel location={milan} date={date} now={now + 1000} options={defaultSettings} />);
    expect(host.querySelector('.wheel-seg')).toBe(before);
  });
});

describe('SolarWheel day view', () => {
  it('has no Sun marker or slider and shows the given centre', () => {
    mount(
      'en',
      <SolarWheel
        location={milan}
        date={date}
        options={defaultSettings}
        centre={{ value: '15h 40m', caption: 'Day length' }}
      />,
    );
    expect(host.querySelector('.wheel-marker')).toBeNull();
    expect(host.querySelector('.wheel-slider')).toBeNull();
    expect(host.querySelector('svg').getAttribute('aria-label')).toContain('day length 15h 40m');
    expect(host.querySelector('.wheel-hub-value').textContent).toBe('15h 40m');
    expect(host.textContent).toContain('Day length');
  });
});

describe('WheelDetail', () => {
  const view = (language: 'en' | 'it', place: Location, day = date, options = defaultSettings) =>
    mount(language, <WheelDetail location={place} date={day} options={options} onBack={() => {}} />);
  const rows = () => [...host.querySelectorAll('.wd-row')].map((row) => row.textContent);
  const alert: Location = { ...milan, name: 'Tromsø', latitude: 69.65, longitude: 18.96, timezone: 'Europe/Oslo' };

  it('describes a normal day with no instant data and no options', () => {
    view('en', milan);
    expect(host.textContent).toContain('Milan');
    for (const title of ['The day', 'Light through the day', 'Twilights']) expect(host.textContent).toContain(title);
    for (const label of ['Sunrise', 'Sunset', 'Solar noon', 'Solar midnight', 'Night length']) {
      expect(host.textContent).toContain(label);
    }
    expect(host.textContent).toMatch(/Azimuth \d+° [NESW]+/);
    expect(host.textContent).toContain('Days are getting longer');
    expect(host.textContent).toContain('Civil twilight');
    expect(host.textContent).toContain('−6° … −0.8°');
    // The wheel is the one of the day: no marker, the day length in the centre.
    expect(host.querySelector('.wheel-marker')).toBeNull();
    expect(host.querySelector('.wheel-hub-value').textContent).toMatch(/^1\dh \d\dm$/);
    // Nothing configurable and nothing that depends on the instant.
    expect(host.querySelector('[role=switch], [role=radio], [role=slider], input')).toBeNull();
    expect(host.textContent).not.toMatch(/Phase|Wheel centre|below horizon|above horizon/);
    // Chronological timeline of the phases, around the day.
    const phases = [...host.querySelectorAll('.wd-list')[2].querySelectorAll('.wd-row')].map(
      (row) => row.querySelector('.wd-label').firstElementChild.nextElementSibling.firstChild.textContent,
    );
    expect(phases.slice(0, 11)).toEqual([
      'Night',
      'Astronomical twilight',
      'Nautical twilight',
      'Blue hour',
      'Golden hour',
      'Day',
      'Golden hour',
      'Blue hour',
      'Nautical twilight',
      'Astronomical twilight',
      'Night',
    ]);
  });

  it('goes back', () => {
    const onBack = vi.fn();
    mount('en', <WheelDetail location={milan} date={date} options={defaultSettings} onBack={onBack} />);
    (host.querySelector('.detail-back') as HTMLElement).click();
    expect(onBack).toHaveBeenCalled();
  });

  it('explains the midnight sun instead of showing empty rows', () => {
    view('en', alert, { year: 2026, month: 6, day: 21 });
    expect(host.textContent).toContain('Midnight sun: the Sun stays above the horizon');
    expect(host.textContent).toContain('No sunrise');
    expect(host.textContent).toContain('No sunset');
    expect(host.textContent).toContain('The Sun never goes below −18°');
    expect(host.textContent).toContain('The Sun never goes below −6°');
    expect(host.textContent).not.toContain('Change from the previous day');
    expect(rows().some((row) => row.includes('Golden hour') && row.includes('until'))).toBe(true);
  });

  it('says "all day" when the Sun stays high for the whole day', () => {
    const svalbard: Location = { ...alert, name: 'Longyearbyen', latitude: 78.22, longitude: 15.65 };
    view('en', svalbard, { year: 2026, month: 6, day: 21 });
    expect(rows().some((row) => row.startsWith('Day') && row.includes('All day'))).toBe(true);
  });

  it('explains the polar night', () => {
    view('en', alert, { year: 2026, month: 12, day: 21 });
    expect(host.textContent).toContain('Polar night: the Sun stays below the horizon');
    expect(host.textContent).toContain('The Sun never rises above +6°');
    expect(host.querySelector('.wheel-hub-value').textContent).toBe('0h 00m');
  });

  it('works at the equator, where the Sun is overhead at the equinox', () => {
    const equator: Location = { ...milan, name: 'Equator', latitude: 0, longitude: 0, timezone: 'UTC' };
    view('en', equator, { year: 2026, month: 3, day: 20 });
    expect(host.textContent).toContain('0.0');
  });

  it('works in the southern hemisphere, with the days getting longer in September', () => {
    const sydney: Location = {
      ...milan,
      name: 'Sydney',
      latitude: -33.87,
      longitude: 151.2,
      timezone: 'Australia/Sydney',
    };
    view('en', sydney, { year: 2026, month: 9, day: 15 });
    expect(host.textContent).toContain('Days are getting longer');
    // The Sun at noon is in the north.
    expect(rows().find((row) => row.startsWith('Sunrise'))).toMatch(/Azimuth [6-9]\d° E/);
  });

  it('has Italian texts only', () => {
    view('it', milan);
    expect(host.querySelector('h1').textContent).toBe('Quadrante solare');
    expect(host.querySelector('.detail-back').getAttribute('aria-label')).toBe('Indietro');
    for (const label of [
      'La giornata',
      'La luce nella giornata',
      'Crepuscoli',
      'Alba',
      'Tramonto',
      'Mezzogiorno solare',
    ]) {
      expect(host.textContent).toContain(label);
    }
    for (const label of ['Durata del giorno', 'Crepuscolo civile', 'Anello esterno', 'Giorno']) {
      expect(host.textContent).toContain(label);
    }
    expect(host.textContent).not.toMatch(
      /Solar Wheel|Sunrise|Sunset|Twilight|Golden|Blue hour|Day length|Night|Civil|Outer ring|The day/,
    );
    view('it', alert, { year: 2026, month: 12, day: 21 });
    expect(host.textContent).toContain('Notte polare');
    expect(host.textContent).not.toMatch(/The Sun|Polar|does not/);
  });

  it('writes the day offset with the translated unit', () => {
    // Summer time pushes solar midnight past 01:00 of the next day.
    view('it', milan);
    expect(host.textContent).toContain('+1 g');
    expect(host.textContent).not.toContain('+1 d');
  });
});

describe('wheel detail times', () => {
  it('shows the same sunrise minute as formatTime, without rounding up', () => {
    const sunriseOf = (day: typeof date) => {
      const { sunrise } = dailyEvents(milan, day, milan.timezone, { elevationCorrection: true }).events;
      return sunrise.kind === 'time' ? sunrise.time : 0;
    };
    let day = date;
    while (new Date(sunriseOf(day)).getUTCSeconds() < 30) day = addDays(day, 1);
    mount('en', <WheelDetail location={milan} date={day} options={defaultSettings} onBack={() => undefined} />);
    const row = [...host.querySelectorAll('.wd-row')].find(
      (r) => r.querySelector('.wd-label')?.textContent === 'Sunrise',
    );
    expect(row?.querySelector('.wheel-mono')?.textContent).toBe(formatTime(sunriseOf(day), milan.timezone));
  });
});
