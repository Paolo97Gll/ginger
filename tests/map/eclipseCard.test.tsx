// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Location } from '../../src/app/types';
import { eclipsePath, visibleMaximum } from '../../src/eclipse';
import { findEntry, getCatalog } from '../../src/eclipses/catalog';
import { formatObscuration } from '../../src/eclipses/format';
import { I18nProvider, type Language } from '../../src/i18n';
import { EclipseCard } from '../../src/map/EclipseCard';

const rome: Location = {
  name: 'Rome',
  latitude: 41.9,
  longitude: 12.5,
  timezone: 'Europe/Rome',
  source: 'city',
};
const tromso: Location = { ...rome, name: 'Tromsø', latitude: 69.65, longitude: 18.96, timezone: 'Europe/Oslo' };

let container: HTMLElement;

async function show(place: Location, language: Language = 'en') {
  const entry = findEntry(getCatalog(), '2026-08-12');
  await act(async () => {
    render(
      <I18nProvider language={language}>
        <EclipseCard
          entry={entry}
          path={eclipsePath(entry.record)}
          place={place}
          onDetail={() => {}}
          onClose={() => {}}
        />
      </I18nProvider>,
      container,
    );
  });
  return container.textContent;
}

describe('EclipseCard of a partial eclipse', () => {
  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    act(() => render(null, container));
    container.remove();
  });

  it('shows the obscuration at the maximum', async () => {
    const text = await show(tromso);
    expect(text).toMatch(/Obscuration[\d.]+%at maximum/);
    expect(text).not.toContain('Magnitude');
  });

  it('shows the value at sunset, the same as the detail, when the maximum is after sunset', async () => {
    const entry = findEntry(getCatalog(), '2026-08-12');
    const seen = visibleMaximum(getCatalog().circumstances(entry.index, rome));
    expect(await show(rome, 'it')).toContain(`Oscuramento${formatObscuration(seen.obscuration, 'it')}Al tramonto`);
  });
});
