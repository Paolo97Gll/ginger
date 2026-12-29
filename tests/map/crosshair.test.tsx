// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { locationStore } from '../../src/app/location';
import type { Location } from '../../src/app/types';
import { I18nProvider } from '../../src/i18n';
import { Crosshair } from '../../src/map/Crosshair';
import type { MapView } from '../../src/map/MapView';
import type { LngLat } from '../../src/map/night';

vi.mock('../../src/app/coordinates', () => ({
  placeAt: async (at: { latitude: number; longitude: number }, name: string) => ({
    ...at,
    name,
    timezone: 'Europe/Rome',
    source: 'custom',
  }),
}));

const initial: Location = {
  name: 'Milan',
  latitude: 45.4642,
  longitude: 9.19,
  elevation: 122,
  timezone: 'Europe/Rome',
  source: 'city',
};

describe('Crosshair', () => {
  const root = document.createElement('div');
  afterEach(() => act(() => render(null, root)));

  it('keeps the initial place until the map moves 50 m, then builds a new point', async () => {
    let move: (centre: LngLat) => void;
    const view = {
      centre: (): LngLat => [initial.longitude, initial.latitude],
      setBottomPadding: () => {},
      watchCentre: (listener: (centre: LngLat) => void) => {
        move = listener;
        return () => {};
      },
    } as unknown as MapView;
    const select = vi.spyOn(locationStore, 'selectPlace').mockImplementation(() => undefined);
    act(() =>
      render(
        <I18nProvider language="en">
          <Crosshair view={view} initial={initial} onBack={() => {}} onAdded={() => {}} />
        </I18nProvider>,
        root,
      ),
    );
    const use = () => act(async () => root.querySelector<HTMLButtonElement>('.map-actions .btn-secondary').click());

    // About 20 m north.
    act(() => move([initial.longitude, initial.latitude + 0.0002]));
    await use();
    expect(select).toHaveBeenLastCalledWith(initial);

    expect(select).toHaveBeenCalledTimes(1);

    // About 110 m north.
    act(() => move([initial.longitude, initial.latitude + 0.001]));
    await use();
    await vi.waitFor(() => expect(select).toHaveBeenCalledTimes(2));
    expect(select).toHaveBeenLastCalledWith({
      latitude: initial.latitude + 0.001,
      longitude: initial.longitude,
      name: '',
      timezone: 'Europe/Rome',
      source: 'custom',
    });
    select.mockRestore();
  });
});
