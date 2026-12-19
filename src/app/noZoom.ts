/**
 * Blocks pinch zoom, which Safari on iOS allows even with `user-scalable=no` (the viewport meta and `touch-action` cover
 * the other browsers and the double tap). Safari reports pinches as `gesture*` events; other browsers as `touchmove`
 * with more than one finger.
 */
export function disableZoomGestures(target: Document): void {
  const block = (event: Event) => event.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    target.addEventListener(type, block, { passive: false });
  }
  target.addEventListener(
    'touchmove',
    (event: TouchEvent) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );
}
