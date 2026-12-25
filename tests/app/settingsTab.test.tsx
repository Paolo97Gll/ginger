// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import { settingsStore } from '../../src/app/settings';
import SettingsTab from '../../src/app/SettingsTab';
import { defaultSettings } from '../../src/app/types';
import { I18nProvider } from '../../src/i18n';

const host = document.createElement('div');

afterEach(() => {
  render(null, host);
  settingsStore.update({ ...defaultSettings });
});

describe('SettingsTab wheel options', () => {
  it('shares the options of the wheel with the detail screen', async () => {
    await act(() =>
      render(
        <I18nProvider language="it">
          <SettingsTab />
        </I18nProvider>,
        host,
      ),
    );
    expect(host.textContent).toContain('Centro del quadrante');
    expect(host.textContent).toContain('Elevazione sull’orizzonte e azimut del Sole');
    const radio = (name: string) =>
      [...host.querySelectorAll('[role=radio]')].find(
        (r) => (r.querySelector('.option-title') ?? r).textContent === name,
      ) as HTMLElement;
    await act(() => radio('Ombra').click());
    expect(settingsStore.state.hub).toBe('shadow');
    expect(radio('Ombra').getAttribute('aria-checked')).toBe('true');
    expect(host.textContent).toContain('Lunghezza dell’ombra di un oggetto');
    expect(host.textContent).toContain('Elevazione sull’orizzonte e azimut del Sole');
    await act(() => radio('Magnetico').click());
    expect(settingsStore.state.north).toBe('magnetic');
    expect(host.textContent).toContain('Nord della bussola');
    expect(radio('Vero')).toBeTruthy();
  });
});

describe('option controls', () => {
  it('has one tab stop per group and arrow keys move the centre selection', async () => {
    await act(() =>
      render(
        <I18nProvider language="en">
          <SettingsTab />
        </I18nProvider>,
        host,
      ),
    );
    const list = host.querySelector('.option-list') as HTMLElement;
    expect(list.getAttribute('role')).toBe('radiogroup');
    const rows = [...list.querySelectorAll('[role=radio]')] as HTMLElement[];
    expect(rows.map((row) => row.tabIndex)).toEqual([0, -1, -1, -1]);
    await act(() => {
      rows[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    });
    expect(settingsStore.state.hub).toBe('shadow');
    await act(() => {
      rows[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    });
    expect(settingsStore.state.hub).toBe('position');
    await act(() => {
      rows[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    });
    expect(settingsStore.state.hub).toBe('none');
  });
});

describe('map section', () => {
  it('chooses between the globe, the default, and the flat map', async () => {
    await act(() =>
      render(
        <I18nProvider language="it">
          <SettingsTab />
        </I18nProvider>,
        host,
      ),
    );
    const radio = (name: string) =>
      [...host.querySelectorAll('[role=radio]')].find((r) => r.textContent === name) as HTMLElement;
    expect(radio('Globo').getAttribute('aria-checked')).toBe('true');
    await act(() => radio('Piana').click());
    expect(settingsStore.state.mapProjection).toBe('mercator');
    expect(radio('Piana').getAttribute('aria-checked')).toBe('true');
  });
});

describe('place section', () => {
  it('only links to the Places tab', async () => {
    location.hash = '#settings';
    await act(() =>
      render(
        <I18nProvider language="en">
          <SettingsTab />
        </I18nProvider>,
        host,
      ),
    );
    const texts = [...host.querySelectorAll('button')].map((b) => b.textContent);
    expect(texts).not.toContain('Use my location');
    expect(host.querySelector('input.search-input')).toBeNull();
    const change = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Change place') as HTMLElement;
    await act(() => change.click());
    expect(location.hash).toBe('#places');
  });
});
