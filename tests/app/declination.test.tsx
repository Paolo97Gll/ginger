// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import { type MagneticNorth, useMagneticDeclination } from '../../src/app/declination';
import type { Location, NorthMode } from '../../src/app/types';
import { MagneticNotice } from '../../src/components/MagneticNotice';
import { I18nProvider } from '../../src/i18n';

const milan: Location = { name: 'Milan', latitude: 45.46, longitude: 9.19, timezone: 'Europe/Rome', source: 'city' };
const UTC = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

/** Renders the hook with its notice and returns both once the lazily imported model has answered. */
async function magneticAt(
  location: Location,
  now: number,
  north: NorthMode = 'magnetic',
): Promise<{ value: MagneticNorth; notice: string | undefined }> {
  let value: MagneticNorth;
  function Probe(): preact.JSX.Element {
    value = useMagneticDeclination(location, north, now);
    return <MagneticNotice show={value.fallback} />;
  }
  await act(() =>
    render(
      <I18nProvider language="en">
        <Probe />
      </I18nProvider>,
      document.body,
    ),
  );
  // Let the dynamic import resolve, then flush the re-render it triggers.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  return { value, notice: document.body.querySelector('.notice')?.textContent };
}

describe('useMagneticDeclination', () => {
  afterEach(() => render(null, document.body));

  it('gives the declination while the model is valid, with no notice', async () => {
    const { value, notice } = await magneticAt(milan, UTC(2027, 6, 1));
    expect(value.degrees).toBeGreaterThan(0);
    expect(value.fallback).toBe(false);
    expect(notice).toBeUndefined();
  });

  it('falls back to true north outside the model validity and shows the notice', async () => {
    for (const year of [2150, 1950]) {
      const { value, notice } = await magneticAt(milan, UTC(year, 6, 1));
      expect(value).toEqual(expect.objectContaining({ degrees: undefined, fallback: true }));
      expect(notice).toContain('true north');
    }
  });

  it('falls back in the blackout zone near the magnetic poles', async () => {
    const { value } = await magneticAt({ ...milan, latitude: 85.5, longitude: 135.5 }, UTC(2027, 6, 1));
    expect(value.fallback).toBe(true);
  });

  it('shows no notice with true north, whatever the date', async () => {
    const { value, notice } = await magneticAt(milan, UTC(2150, 6, 1), 'true');
    expect(value).toEqual({ fallback: false });
    expect(notice).toBeUndefined();
  });
});
