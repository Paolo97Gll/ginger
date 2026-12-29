// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { locationStore } from '../../src/app/location';
import { settingsStore } from '../../src/app/settings';
import { defaultSettings, type Location } from '../../src/app/types';
import { localCircumstances } from '../../src/eclipse';
import EclipseLive from '../../src/eclipses/EclipseLive';
import { I18nProvider, type Language } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { it as itStrings } from '../../src/i18n/it';
import { ECLIPSE_2027 } from '../eclipse/records';

const luxor: Location = {
  name: 'Luxor',
  latitude: 25.52,
  longitude: 33.19,
  elevation: 80,
  timezone: 'Africa/Cairo',
  source: 'city',
};
const total = localCircumstances(ECLIPSE_2027, luxor, { deltaT: 71.7 });

let root: HTMLElement;

function mount(language: Language = 'en', onClose = (): void => undefined, place = luxor) {
  act(() =>
    render(
      <I18nProvider language={language}>
        <EclipseLive circumstances={total} location={place} onClose={onClose} />
      </I18nProvider>,
      root,
    ),
  );
}

/** Moves the fake clock to `ms` and lets the shared clock tick. */
function goTo(ms: number) {
  act(() => {
    vi.setSystemTime(ms);
    vi.advanceTimersByTime(1000);
  });
}

const text = () => root.textContent ?? '';

describe('EclipseLive', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(total.c1.time - 600_000);
    settingsStore.update({ ...defaultSettings });
    root = document.createElement('div');
    document.body.append(root);
  });

  afterEach(() => {
    act(() => render(null, root));
    root.remove();
    vi.useRealTimers();
  });

  it('says a GPS place with no positions coming in is the last one, and offers to retry', () => {
    mount();
    expect(root.querySelector('.gps-notice')).toBeNull();
    expect(root.querySelector('.subtitle').textContent).toBe('Luxor');

    const retry = vi.spyOn(locationStore, 'startGps').mockImplementation(() => undefined);
    mount('en', undefined, { ...luxor, source: 'gps' });
    expect(root.querySelector('.subtitle').textContent).toBe('Last position, near Luxor');
    act(() => root.querySelector<HTMLButtonElement>('.gps-notice button').click());
    expect(retry).toHaveBeenCalledOnce();
    retry.mockRestore();
  });

  it('shows the place clock with seconds and the zone, and the wait for C1', () => {
    mount();
    expect(root.querySelector('.live-time')?.textContent).toMatch(/^\d\d:\d\d:\d\d$/);
    expect(text()).toContain('Luxor');
    expect(text()).toContain('Waiting for the first contact');
    expect(text()).toContain('Next: C1');
    expect(root.querySelector('.live-countdown')?.textContent).toMatch(/^0:(09:5\d|10:0[01])$/);
  });

  it('follows the phases and counts down live', () => {
    mount();
    goTo(total.c1.time + 120_000);
    expect(text()).toContain('Partial eclipse in progress');
    expect(text()).toContain('Next: C2');
    expect(root.querySelectorAll('.is-past')).toHaveLength(1);
    expect(root.querySelector('.is-past')?.textContent).toMatch(/0:02:\d\d ago/);

    const before = root.querySelector('.live-countdown')?.textContent;
    goTo(total.c1.time + 125_000);
    expect(root.querySelector('.live-countdown')?.textContent).not.toBe(before);

    goTo((total.c2.time + total.max.time) / 2);
    expect(text()).toContain('Totality in progress');
    expect(text()).toContain('Next: Maximum');
    expect(root.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).not.toBe('0');

    goTo(total.c4.time + 90_000);
    expect(text()).toContain('The eclipse is over');
    expect(root.querySelector('.live-countdown')).toBeNull();
    expect(root.querySelectorAll('.is-past')).toHaveLength(5);
    expect(text()).toMatch(/Last: C4.*0:01:\d\d ago/);
  });

  it('shows obscuration only while the eclipse is in progress', () => {
    mount();
    expect(text()).not.toContain('%');
    goTo(total.max.time);
    expect(text()).toContain('100.0%');
    expect(text()).toContain('Sun altitude');
  });

  it('marks the contacts with the Sun below the horizon', () => {
    const night = { ...total, c4: { ...total.c4, sunUp: false } };
    act(() =>
      render(
        <I18nProvider language="en">
          <EclipseLive circumstances={night} location={luxor} onClose={() => undefined} />
        </I18nProvider>,
        root,
      ),
    );
    expect(root.querySelectorAll('.live-row-note')).toHaveLength(1);
    expect(text()).toContain('not visible');
  });

  it('speaks Italian with the same structure', () => {
    mount('it');
    goTo(total.c1.time + 60_000);
    expect(text()).toContain('Eclissi in corso');
    expect(text()).toContain('Eclissi parziale in corso');
    expect(text()).toMatch(/tra \d:\d\d:\d\d/);
    expect(text()).toMatch(/\d:\d\d:\d\d fa/);
  });

  it('shows the enlarged Sun and Moon only while the eclipse is in progress, following the clock', () => {
    mount();
    expect(root.querySelector('.live-disc')).toBeNull();
    goTo(total.c1.time + 60_000);
    const disc = () => root.querySelector('.live-disc .sky-disc')?.getAttribute('aria-label');
    const early = disc();
    expect(early).toContain('Enlarged view of the eclipse');
    goTo(total.max.time);
    expect(disc()).not.toBe(early);
    expect(root.querySelector('.live-disc .sky-motion polyline')).not.toBeNull();
    goTo(total.c4.time + 60_000);
    expect(root.querySelector('.live-disc')).toBeNull();
  });

  it('shows the safety reminder for the kind of eclipse', () => {
    mount();
    expect(root.querySelector('.live-safety')?.textContent).toContain('until totality begins');
    goTo(total.max.time);
    expect(root.querySelector('.live-safety')?.textContent).toContain('by the times calculated for this place');
  });

  it('saves the sound toggle on the device and notes when the screen cannot be kept on', async () => {
    mount();
    // No Screen Wake Lock in the test environment.
    await act(async () => undefined);
    expect(text()).toContain('cannot keep the screen on');
    const toggle = root.querySelector<HTMLButtonElement>('[role=switch]');
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
    act(() => toggle?.click());
    expect(settingsStore.state.eclipseSound).toBe(true);
    expect(root.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
  });

  it('asks for a tap while the saved sound setting has no audio yet', () => {
    settingsStore.update({ eclipseSound: true });
    mount();
    expect(text()).toContain('Tap to turn the sound on');
  });

  it('calls onClose from the back button', () => {
    const onClose = vi.fn();
    mount('en', onClose);
    act(() => root.querySelector<HTMLButtonElement>('.icon-btn')?.click());
    expect(onClose).toHaveBeenCalled();
  });
});

describe('live strings', () => {
  it('has the same keys in English and Italian', () => {
    const keys = (dictionary: object) =>
      Object.keys(dictionary)
        .filter((key) => key.startsWith('live.'))
        .sort();
    expect(keys(itStrings)).toEqual(keys(en));
    expect(keys(en).length).toBeGreaterThan(30);
  });
});
