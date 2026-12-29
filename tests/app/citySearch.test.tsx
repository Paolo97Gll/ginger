// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it, vi } from 'vitest';

import { CitySearch } from '../../src/app/CitySearch';
import { I18nProvider } from '../../src/i18n';

vi.mock('../../src/app/cities', () => ({
  searchCities: () => Promise.reject(new Error('worker failed')),
  cityName: () => '',
}));

describe('CitySearch', () => {
  it('says the search failed, not that nothing was found, and keeps the fallback', async () => {
    const root = document.createElement('div');
    act(() =>
      render(
        <I18nProvider language="en">
          <CitySearch onPick={() => {}} whenEmpty={(query) => <button>online {query}</button>} />
        </I18nProvider>,
        root,
      ),
    );
    const input = root.querySelector('input');
    await act(async () => {
      input.value = 'Rome';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await vi.waitFor(() => expect(root.textContent).toContain('The offline search did not work.'));
    expect(root.textContent).not.toContain('No city found');
    expect(root.querySelector('button').textContent).toBe('online Rome');
    act(() => render(null, root));
  });
});
