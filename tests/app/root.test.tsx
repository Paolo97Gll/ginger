// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { locationStore } from '../../src/app/location';
import { Root } from '../../src/app/Root';

describe('Root', () => {
  afterEach(() => vi.restoreAllMocks());

  it('resumes the GPS at launch and again each time the app comes back to the foreground', () => {
    const resume = vi.spyOn(locationStore, 'resumeGps').mockResolvedValue();
    const host = document.createElement('div');
    act(() => render(<Root />, host));
    expect(resume).toHaveBeenCalledTimes(1);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(resume).toHaveBeenCalledTimes(1);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(resume).toHaveBeenCalledTimes(2);

    act(() => render(null, host));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(resume).toHaveBeenCalledTimes(2);
  });
});
