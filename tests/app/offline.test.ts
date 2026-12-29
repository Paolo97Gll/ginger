// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { reloadWhenNotLive } from '../../src/app/offline';

const go = (hash: string) => {
  location.hash = hash;
  window.dispatchEvent(new Event('hashchange'));
};

describe('reloadWhenNotLive', () => {
  it('reloads at once outside the live screen', () => {
    location.hash = '#eclipses';
    const reload = vi.fn();
    reloadWhenNotLive(reload);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits until the live screen is left', () => {
    location.hash = '#eclipses/2027-08-02/live';
    const reload = vi.fn();
    reloadWhenNotLive(reload);
    go('#eclipses/2026-08-12/live');
    expect(reload).not.toHaveBeenCalled();
    go('#eclipses/2027-08-02');
    go('#today');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
