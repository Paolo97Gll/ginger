// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { locationStore } from '../../src/app/location';
import { settingsStore } from '../../src/app/settings';
import { TodayTab } from '../../src/app/TodayTab';
import { defaultSettings } from '../../src/app/types';
import { Segmented } from '../../src/components/Controls';
import { TabBar } from '../../src/components/TabBar';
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
  population: 1_000_000,
} as City;

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(() => {
  act(() => render(null, container));
  container.remove();
});

const mount = (child: preact.ComponentChildren) =>
  act(() => render(<I18nProvider language="en">{child}</I18nProvider>, container));
const press = (target: EventTarget, key: string) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });

describe('navigation', () => {
  it('is a labelled landmark that marks the current section', () => {
    const onSelect = vi.fn();
    mount(<TabBar active="map" onSelect={onSelect} />);
    const nav = container.querySelector('nav');
    expect(nav.getAttribute('aria-label')).toBe('Main navigation');
    const current = [...container.querySelectorAll('[aria-current="page"]')];
    expect(current.map((button) => button.textContent)).toEqual(['Map']);
    act(() => (container.querySelectorAll('button')[0] as HTMLElement).click());
    expect(onSelect).toHaveBeenCalledWith('today');
  });
});

describe('segmented control', () => {
  it('has one tab stop and moves the selection with the arrow keys', () => {
    const onChange = vi.fn();
    const options = [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
      { value: 'c', label: 'C' },
    ];
    mount(<Segmented label="Pick" value="a" options={options} onChange={onChange} />);
    const buttons = [...container.querySelectorAll('button')];
    expect(buttons.map((button) => button.tabIndex)).toEqual([0, -1, -1]);
    press(buttons[0], 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith('b');
    press(buttons[0], 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith('c');
  });
});

describe('Today keyboard and ticking', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(Date.UTC(2026, 4, 14, 12, 0, 0));
    act(() => locationStore.selectCity(milan));
  });
  afterEach(() => {
    settingsStore.update({ ...defaultSettings });
    vi.useRealTimers();
  });

  it('changes the day with the arrows and goes back with T, but not while typing', () => {
    mount(<TodayTab />);
    press(document.body, 'ArrowRight');
    expect(container.textContent).toContain('Fri 15 May');
    press(document.body, 'ArrowLeft');
    press(document.body, 'ArrowLeft');
    expect(container.textContent).toContain('Wed 13 May');
    const input = document.createElement('input');
    document.body.append(input);
    press(input, 'ArrowRight');
    input.remove();
    expect(container.textContent).toContain('Wed 13 May');
    press(document.body, 't');
    expect(container.textContent).toContain('Thu 14 May');
  });

  it('counts down in the wheel centre every second with the next-change hub', () => {
    settingsStore.update({ hub: 'transition' });
    mount(<TodayTab />);
    const seconds = () => {
      const [h, m, s] = container.querySelector('.wheel-hub-value').textContent.split(':').map(Number);
      return h * 3600 + m * 60 + s;
    };
    const start = seconds();
    for (let i = 1; i <= 3; i++) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(seconds()).toBe(start - i);
    }
  });
});
