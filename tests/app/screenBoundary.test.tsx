// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/app/App';
import { I18nProvider } from '../../src/i18n';

// A chunk that does not load.
vi.mock('../../src/app/PlacesTab', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

const root = document.createElement('div');

async function go(hash: string) {
  await act(async () => {
    location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('App with a screen that fails to load', () => {
  afterEach(() => act(() => render(null, root)));

  it('offers to reload, keeps the tab bar and leaves the error on another tab', async () => {
    document.body.append(root);
    location.hash = '#places';
    await act(async () => {
      render(
        <I18nProvider language="en">
          <App />
        </I18nProvider>,
        root,
      );
    });
    await vi.waitFor(() => expect(root.querySelector('[role=alert] button')?.textContent).toBe('Reload'));
    expect(root.querySelector('nav button, nav a')).not.toBeNull();

    await go('#today');
    await vi.waitFor(() => expect(root.querySelector('[role=alert]')).toBeNull());
    expect(root.querySelector('main').textContent).not.toBe('');
  });
});
