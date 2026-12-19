// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Location } from '../../src/app/types';
import { localCircumstances } from '../../src/eclipse';
import { EclipseDetail } from '../../src/eclipses/EclipseDetail';
import { compassMarks, elevationLines, moonOffset, skyFrame } from '../../src/eclipses/sky/layout';
import { peakFinderUrl } from '../../src/eclipses/sky/peakfinder';
import SkySection from '../../src/eclipses/sky/SkySection';
import { I18nProvider, type Language } from '../../src/i18n';
import { ECLIPSE_2026, ECLIPSE_2027 } from '../eclipse/records';

const luxor = { latitude: 25.52, longitude: 33.19 };
const valencia = { latitude: 39.47, longitude: -0.38 };
const total = localCircumstances(ECLIPSE_2027, luxor, { deltaT: 71.7 });
const lowSun = localCircumstances(ECLIPSE_2026, valencia, { deltaT: 74 });
const tarifa: Location = {
  name: 'Tarifa',
  latitude: 36.0143,
  longitude: -5.6044,
  elevation: 10,
  timezone: 'Europe/Madrid',
  source: 'city',
};

let container: HTMLElement;
let online = true;

async function show(node: preact.ComponentChild, language: Language = 'en') {
  await act(async () => {
    render(<I18nProvider language={language}>{node}</I18nProvider>, container);
    await vi.dynamicImportSettled();
  });
}
const slider = () => container.querySelector<HTMLInputElement>('input[type=range]');
const contacts = () => [...container.querySelectorAll<HTMLButtonElement>('.eclipse-sky [role=radio]')];
const pressed = () => contacts().find((contact) => contact.getAttribute('aria-checked') === 'true')?.textContent;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});
afterEach(() => {
  act(() => render(null, container));
  container.remove();
  vi.restoreAllMocks();
});

describe('layout', () => {
  it('keeps the horizon in view for any Sun elevation', () => {
    for (const e of [-30, -5, 5, 30, 50, 70, 89]) {
      const frame = skyFrame([e]);
      expect(frame.bottom).toBeLessThan(0);
      expect(frame.top).toBeGreaterThan(Math.max(0, e));
      expect(frame.top).toBeLessThanOrEqual(90);
      expect(e).toBeGreaterThanOrEqual(frame.bottom);
    }
    expect(skyFrame([20]).top).toBe(40);
    expect(skyFrame([70]).top).toBe(82);
  });

  it('shifts the compass marks by the magnetic declination', () => {
    const frame = skyFrame([20]);
    const trueNorth = compassMarks(frame, 0, 0).find((m) => m.bearing === 0);
    const magnetic = compassMarks(frame, 0, 10).find((m) => m.bearing === 0);
    expect(magnetic.x - trueNorth.x).toBeCloseTo(10 * frame.scale, 9);
    expect(elevationLines(frame)).not.toContain(0);
  });

  it('places the Moon in the horizon frame from the vertex angle', () => {
    expect(moonOffset(1, 0, 10)).toEqual({ x: -0, y: -10 }); // towards the zenith: up
    expect(moonOffset(1, 90, 10).x).toBeCloseTo(-10, 9); // 90 degrees from the zenith: to the left
    expect(moonOffset(0.5, 180, 10).y).toBeCloseTo(5, 9);
  });
});

describe('PeakFinder URL', () => {
  it('follows the documented format and sends no name or elevation', () => {
    const url = new URL(
      peakFinderUrl({ latitude: 25.52345678, longitude: -33.19 }, 123.456, 62, Date.UTC(2027, 7, 2, 10, 47, 19, 500)),
    );
    expect(url.origin + url.pathname).toBe('https://www.peakfinder.com/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lat: '25.5235',
      lng: '-33.1900',
      azi: '123.5',
      alt: '25.0',
      fov: '60',
      date: '2027-08-02T10:47:19Z',
    });
  });
});

describe('SkySection', () => {
  it('starts at the maximum and describes the sky for assistive technology', async () => {
    await show(<SkySection circumstances={total} zone="Africa/Cairo" />);
    expect(pressed()).toBe('Max');
    expect(contacts().map((c) => c.textContent)).toEqual(['C1', 'C2', 'Max', 'C3', 'C4']);
    const label = container.querySelector('svg.sky-view').getAttribute('aria-label');
    expect(label).toMatch(
      /^Sky at \d\d:\d\d:\d\d: the Sun is \d+\.\d° above the horizon, azimuth \d+° [A-Z]+\. Magnitude 1\.0\d\d, 100\.0% /,
    );
    expect(container.querySelector('svg.sky-view').getAttribute('role')).toBe('img');
    expect(container.querySelector('svg.sky-disc').getAttribute('aria-label')).toContain('zenith up');
    expect(slider().getAttribute('aria-valuetext')).toMatch(/^\d\d:\d\d:\d\d, magnitude 1\.0\d\d$/);
    expect(container.querySelector('.tag-warn')).toBeNull();
  });

  it('offers only the existing contacts', async () => {
    const partial = localCircumstances(ECLIPSE_2026, { latitude: 41.39, longitude: 2.17 }, { deltaT: 74 });
    await show(<SkySection circumstances={partial} zone="Europe/Madrid" />);
    expect(contacts().map((c) => c.textContent)).toEqual(['C1', 'Max', 'C4']);
  });

  it('jumps to a contact with the contacts and follows the slider', async () => {
    await show(<SkySection circumstances={total} zone="Africa/Cairo" />);
    await act(() => contacts()[0].click());
    expect(pressed()).toBe('C1');
    expect(slider().value).toBe('0');
    expect(slider().getAttribute('aria-valuetext')).toMatch(/magnitude 0\.000$/);
    await act(() => contacts()[4].click());
    expect(slider().value).toBe(slider().max);
    // Moving the slider leaves the contacts and shows an intermediate magnitude.
    await act(() => {
      slider().value = String(Math.round(Number(slider().max) / 4));
      slider().dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(pressed()).toBeUndefined();
    expect(contacts()[0].tabIndex).toBe(0);
    const magnitude = Number(slider().getAttribute('aria-valuetext').split('magnitude ')[1]);
    expect(magnitude).toBeGreaterThan(0.05);
    expect(magnitude).toBeLessThan(1);
  });

  it('labels the Sun below the horizon', async () => {
    // The Valencia eclipse ends after sunset: the last contact is below the horizon, the maximum is not.
    expect(lowSun.c4.sunUp).toBe(false);
    expect(lowSun.max.sunUp).toBe(true);
    await show(<SkySection circumstances={lowSun} zone="Europe/Madrid" />);
    for (const contact of contacts()) {
      await act(() => contact.click());
      const below = container.querySelector('.tag-warn') !== null;
      const type = (['c1', 'c2', 'max', 'c3', 'c4'] as const).filter((k) => lowSun[k])[contacts().indexOf(contact)];
      expect(below).toBe(!lowSun[type].sunUp);
      expect(container.querySelector('svg.sky-view').getAttribute('aria-label')).toContain(
        below ? 'below the horizon' : 'above the horizon',
      );
      expect(container.querySelector('svg.sky-view .sky-below') !== null).toBe(below);
    }
  });

  it('is written in Italian too', async () => {
    await show(<SkySection circumstances={total} zone="Africa/Cairo" />, 'it');
    expect(container.querySelector('h2').textContent).toBe('Cielo all’orizzonte');
    expect(container.querySelector('svg.sky-view').getAttribute('aria-label')).toContain('sopra l’orizzonte');
  });
});

describe('PeakFinder link', () => {
  it('is a plain external link with the privacy notice next to it', async () => {
    await show(<SkySection circumstances={total} zone="Africa/Cairo" />);
    const link = container.querySelector<HTMLAnchorElement>('a.sky-peak-link');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    const url = new URL(link.href);
    expect(url.hostname).toBe('www.peakfinder.com');
    expect(url.searchParams.get('lat')).toBe('25.5200');
    expect(url.searchParams.get('azi')).toBe(total.max.sun.azimuth.toFixed(1));
    expect(url.searchParams.get('date')).toBe(new Date(total.max.time).toISOString().replace(/\.\d{3}Z$/, 'Z'));
    const notice = container.querySelector('#sky-peak-text').textContent;
    expect(notice).toContain('coordinates');
    expect(link.getAttribute('aria-describedby')).toBe('sky-peak-text');
    expect(container.querySelector('link[rel=prefetch]')).toBeNull();
  });

  it('becomes a disabled item with a note while offline', async () => {
    online = false;
    await show(<SkySection circumstances={total} zone="Africa/Cairo" />);
    expect(container.querySelector('a.sky-peak-link')).toBeNull();
    const disabled = container.querySelector('.sky-peak-link');
    expect(disabled.getAttribute('aria-disabled')).toBe('true');
    expect(container.textContent).toContain('You are offline');
    online = true;
    await act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(container.querySelector('a.sky-peak-link')).not.toBeNull();
  });
});

describe('EclipseDetail sky section', () => {
  it('is loaded lazily for a place that sees the eclipse, and absent otherwise', async () => {
    await show(<EclipseDetail id="2027-08-02" location={tarifa} />);
    expect(container.querySelector('.eclipse-sky')).not.toBeNull();
    await show(<EclipseDetail id="2027-02-06" location={{ ...tarifa, latitude: 45.46, longitude: 9.19 }} />);
    expect(container.querySelector('.eclipse-sky')).toBeNull();
  });
});
