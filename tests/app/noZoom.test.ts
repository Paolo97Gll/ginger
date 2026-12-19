// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { disableZoomGestures } from '../../src/app/noZoom';

describe('disableZoomGestures', () => {
  disableZoomGestures(document);

  it('cancels the pinch gestures of Safari', () => {
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      const event = new Event(type, { cancelable: true });
      document.dispatchEvent(event);
      expect(event.defaultPrevented, type).toBe(true);
    }
  });

  it('cancels a touchmove with two fingers but not with one', () => {
    const move = (touches: number) => {
      const event = new Event('touchmove', { cancelable: true }) as Event & { touches: unknown[] };
      event.touches = Array.from({ length: touches }, () => ({}));
      document.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(move(2)).toBe(true);
    expect(move(1)).toBe(false);
  });
});
