// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';

import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { explorationStore } from '../../src/app/exploration';
import { locationStore } from '../../src/app/location';
import { TodayTab } from '../../src/app/TodayTab';
import type { City } from '../../src/data/cities/cities';
import { I18nProvider, type Language } from '../../src/i18n';
import { polarPoint } from '../../src/wheel/geometry';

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
const milan = city('Milan', 45.4642, 9.19, 'Europe/Rome');
const tokyo = city('Tokyo', 35.68, 139.69, 'Asia/Tokyo');
const valencia = city('Valencia', 39.4699, -0.3763, 'Europe/Madrid');

let container: HTMLElement;

async function show(c: City, iso: string, language: Language = 'en') {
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
const q = (selector: string) => container.querySelector(selector) as HTMLElement;
const banner = () => container.querySelector('.when-exploring');
const timeInput = () => q('.time-pick input') as HTMLInputElement;
const click = (selector: string) =>
  act(() => void q(selector).dispatchEvent(new MouseEvent('click', { bubbles: true })));
const press = (target: EventTarget, key: string) =>
  act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const input = (selector: string, value: string) =>
  act(() => {
    const element = q(selector) as HTMLInputElement;
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const current = () => q('.cells-current').textContent;
const solar = () =>
  [...container.querySelectorAll('.cell')].find((c) => c.textContent.includes('Solar time')).textContent;
const pointer = (target: Element, type: string, x = 0, y = 0) =>
  act(() => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { clientX: x, clientY: y, pointerId: 1 });
    target.dispatchEvent(event);
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(() => {
  act(() => render(null, container));
  explorationStore.leave();
  container.remove();
  vi.useRealTimers();
});

describe('Exploration mode', () => {
  it('is live by default: not exploring, and the values follow the clock', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    expect(banner()).toBeNull();
    const before = solar();
    advance(60_000);
    expect(solar()).not.toBe(before);
  });

  it('starts with the day arrows, keeping the time of the clock, and tints the controls', async () => {
    await show(milan, '2026-05-14T10:20:30Z'); // 12:20 in Milan
    click('button[aria-label="Next day"]');
    expect(q('.when-state').getAttribute('role')).toBe('status');
    expect(banner().textContent).toContain('Exploring');
    expect(banner().textContent).toContain('Fri 15 May');
    expect(timeInput().value).toBe('12:20');
    expect((q('.when-reset') as HTMLButtonElement).disabled).toBe(false);
  });

  it('starts with the date picker, and picking today again goes back to live', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    input('.date-pick input', '2026-12-26');
    expect(banner().textContent).toContain('Sat 26 Dec');
    input('.date-pick input', '2026-05-14');
    expect(banner()).toBeNull();
  });

  it('starts with the time input and then stays exploring even back on today', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    input('.date-pick input', '2026-05-15');
    input('.time-pick input', '14:30');
    click('button[aria-label="Previous day"]');
    expect(banner()).not.toBeNull();
    expect(timeInput().value).toBe('14:30');
    click('.when-reset');
    expect(banner()).toBeNull();
  });

  it('goes back to live when the date returns to today and the time was never touched', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    click('button[aria-label="Next day"]');
    click('button[aria-label="Previous day"]');
    expect(banner()).toBeNull();
  });

  it('is entered by a time change on today too, and the Italian labels are localized', async () => {
    await show(milan, '2026-05-14T10:00:00Z', 'it');
    input('.date-pick input', '2026-12-26');
    expect(banner().textContent).toContain('Esplorazione');
    expect(banner().textContent).toContain('sab 26 dic');
    expect(q('.when-reset').textContent).toBe('Torna a ora');
  });

  it('shows the year when it is not the current one', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    input('.date-pick input', '2027-01-02');
    expect(banner().textContent).toContain('2027');
  });

  it('freezes: nothing ticks while exploring', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    click('button[aria-label="Next day"]');
    const before = [current(), solar(), q('.magic-list').textContent];
    advance(30 * 60_000);
    expect([current(), solar(), q('.magic-list').textContent]).toEqual(before);
    click('.when-reset');
    const live = solar();
    advance(60_000);
    expect(solar()).not.toBe(live);
  });

  it('shows the data of the chosen instant: magic hours relative to it', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    input('.date-pick input', '2026-05-20');
    input('.time-pick input', '12:00');
    const rows = [...container.querySelectorAll('.magic-row')].map((row) => row.textContent);
    expect(rows.length).toBe(4);
    expect(rows[0]).toContain('Ended');
    expect(rows[3]).toMatch(/in \d/);
    input('.time-pick input', '20:50');
    expect(container.querySelector('.magic-row .magic-now')).not.toBeNull();
  });

  it('does not overwrite the time field with the ticking clock while it has the focus', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    expect(timeInput().value).toBe('12:20');
    act(() => timeInput().focus());
    act(() => {
      timeInput().value = '09:15';
    });
    advance(3 * 60_000);
    expect(timeInput().value).toBe('09:15');
    expect(banner()).toBeNull();
    act(() => timeInput().blur());
    expect(timeInput().value).toBe('12:23');
    advance(60_000);
    expect(timeInput().value).toBe('12:24');
  });

  it('leaves with the reset button and the T key', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    for (const leave of [() => click('.when-reset'), () => press(document, 'T')]) {
      input('.date-pick input', '2026-05-20');
      input('.time-pick input', '12:00');
      expect(banner()).not.toBeNull();
      leave();
      expect(banner()).toBeNull();
    }
  });

  it('moves with the keyboard arrows', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    press(document, 'ArrowRight');
    expect(banner().textContent).toContain('Fri 15 May');
  });

  it('keeps the wall-clock when the place changes', async () => {
    await show(milan, '2026-05-14T10:00:00Z');
    input('.date-pick input', '2026-05-20');
    input('.time-pick input', '14:30');
    act(() => locationStore.selectCity(tokyo));
    expect(timeInput().value).toBe('14:30');
    expect(banner().textContent).toContain('Wed 20 May');
  });
});

describe('Day and time controls', () => {
  const nodes = () => ['.when', '.when-day', '.date-pick', '.time-pick', '.when-reset'].map((selector) => q(selector));

  it('are one group in the same place in both modes, with the same elements', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    const live = nodes();
    expect(live.every(Boolean)).toBe(true);
    expect(q('.when').getAttribute('role')).toBe('group');
    expect(q('.when-state').textContent).toBe('Exploring');
    expect(q('.when-exploring')).toBeNull();
    expect((q('.when-reset') as HTMLButtonElement).disabled).toBe(true);
    click('button[aria-label="Next day"]');
    expect(nodes()).toEqual(live);
    expect(q('.when-state').textContent).toBe('Exploring');
    // The group sits after the title block, in the header.
    expect(q('.today-head').lastElementChild).toBe(q('.when'));
    click('.when-reset');
    expect(nodes()).toEqual(live);
    expect(q('.when-exploring')).toBeNull();
  });

  it('shows the live time and ticks with the clock; the offline line stays', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    expect(timeInput().value).toBe('12:20');
    advance(60_000);
    expect(timeInput().value).toBe('12:21');
    expect(q('.today-title').textContent).toContain('Offline');
  });

  it('enters exploration when the time is edited, from the live group', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    input('.time-pick input', '08:05');
    expect(banner()).not.toBeNull();
    expect(timeInput().value).toBe('08:05');
    advance(5 * 60_000);
    expect(timeInput().value).toBe('08:05');
    expect(banner().textContent).toContain('Thu 14 May');
  });

  it('keeps the limits of the supported years on the date picker', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    const date = q('.date-pick input') as HTMLInputElement;
    expect(date.min).toBe('1900-01-01');
    expect(date.max).toBe('2200-12-31');
  });
});

describe('Sun marker', () => {
  const slider = () => q('.wheel-slider');
  const aim = () => {
    // happy-dom has no layout: the dial is a 300 px square at the origin.
    (q('svg.wheel-svg') as unknown as { getBoundingClientRect: () => object }).getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 300,
      height: 300,
    });
  };
  const dragTo = (angle: number) => {
    const [x, y] = polarPoint(angle, 101);
    pointer(slider(), 'pointermove', x, y);
  };

  it('is announced by a caption, a soft shadow and the grab cursor', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    expect(q('.wheel-hint').textContent).toBe('Drag the Sun to change the time');
    expect(slider().querySelector('.wheel-halo')).not.toBeNull();
    const css = readFileSync('src/wheel/wheel.css', 'utf8');
    expect(css).toMatch(/\.wheel-slider \{[^}]*cursor: grab/);
    expect(css).toContain('.wheel-slider:active');
    expect(css).toContain('.wheel-slider:focus-visible .wheel-marker');
    await show(milan, '2026-05-14T10:20:30Z', 'it');
    expect(q('.wheel-hint').textContent).toBe('Trascina il Sole per cambiare l’ora');
  });

  it('is a slider with the time as its text', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    expect(slider().getAttribute('role')).toBe('slider');
    expect(slider().getAttribute('aria-valuetext')).toBe('12:20');
    expect(slider().getAttribute('tabindex')).toBe('0');
  });

  it('is moved by the keyboard: 1 minute, 15 minutes, and it enters exploration', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    press(slider(), 'ArrowRight');
    expect(banner()).not.toBeNull();
    expect(timeInput().value).toBe('12:21');
    press(slider(), 'PageUp');
    expect(timeInput().value).toBe('12:36');
    press(slider(), 'ArrowLeft');
    press(slider(), 'PageDown');
    expect(timeInput().value).toBe('12:20');
    expect(slider().getAttribute('aria-valuetext')).toBe('12:20');
    // The arrows move the Sun, not the day.
    expect(banner().textContent).toContain('Thu 14 May');
  });

  it('is dragged along the dial, snapped to the minute, entering exploration', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    aim();
    pointer(slider(), 'pointerdown');
    dragTo(180);
    expect(timeInput().value).toBe('12:00');
    dragTo(270);
    expect(timeInput().value).toBe('18:00');
    pointer(slider(), 'pointerup');
    dragTo(90);
    expect(timeInput().value).toBe('18:00');
  });

  it('stops at the ends of the day instead of wrapping around midnight', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    aim();
    pointer(slider(), 'pointerdown');
    dragTo(350);
    expect(timeInput().value).toBe('23:20');
    dragTo(10);
    expect(timeInput().value).toBe('23:59');
    dragTo(355);
    expect(timeInput().value).toBe('23:40');
    expect(banner().textContent).toContain('Thu 14 May');
  });

  it('does not open the wheel detail when released', async () => {
    await show(milan, '2026-05-14T10:20:30Z');
    const hash = location.hash;
    click('.wheel-slider');
    expect(location.hash).toBe(hash);
  });
});

describe('Solar eclipses tile while exploring', () => {
  const tile = () => q('.eclipse-card');
  const settle = async () => {
    await act(async () => {
      vi.advanceTimersByTime(400);
      await vi.dynamicImportSettled();
    });
  };

  it('refers to the chosen instant: next eclipse, countdown and progress', async () => {
    await show(valencia, '2026-05-14T10:00:00Z');
    await settle();
    expect(tile().classList.contains('eclipse-card-live')).toBe(false);
    const live = tile().textContent;
    expect(live).toContain('first contact');

    // The 12 August 2026 eclipse at about the maximum (20:30 CEST).
    input('.date-pick input', '2026-08-12');
    input('.time-pick input', '20:30');
    await settle();
    expect(tile().classList.contains('eclipse-card-live')).toBe(true);
    expect(tile().textContent).toContain('In progress');

    // The day after the next one is a different eclipse, not in progress.
    input('.date-pick input', '2026-08-13');
    await settle();
    expect(tile().classList.contains('eclipse-card-live')).toBe(false);
    expect(tile().textContent).not.toBe(live);
    const frozen = tile().textContent;
    advance(10 * 60_000);
    expect(tile().textContent).toBe(frozen);
  });
});
