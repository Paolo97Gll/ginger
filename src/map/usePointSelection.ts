import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

import { placeAt } from '../app/coordinates';
import type { Location } from '../app/types';
import type { MapView } from './MapView';

/** From this width the card and the favorites sit in a side panel. */
const WIDE = '(min-width: 48rem)';

/**
 * The point selected on a map. `selectPoint` is safe to keep from the first render (the map's tap handler): it only
 * uses a ref and state setters.
 */
export function usePointSelection(options: {
  view: MapView | null;
  container: RefObject<HTMLDivElement>;
  side: RefObject<HTMLElement>;
  clearNoPosition: () => void;
  initial?: Location | null;
}) {
  const { view, container, side, clearNoPosition } = options;
  const [selected, setSelected] = useState<Location | null>(options.initial ?? null);
  // Only the answer to the latest tap counts.
  const request = useRef(0);

  const select = (place: Location | null) => {
    request.current++;
    clearNoPosition();
    setSelected(place);
  };

  const selectPoint = async (longitude: number, latitude: number) => {
    const token = ++request.current;
    try {
      const place = await placeAt({ latitude, longitude }, '');
      if (token !== request.current) return;
      clearNoPosition();
      setSelected(place);
    } catch {
      // No time zone there: there is nothing to show.
    }
  };

  // On a narrow screen the card covers the bottom of the map: keep the selected point above it.
  useEffect(() => {
    const card = side.current?.querySelector<HTMLElement>('.map-point');
    if (!view || !selected || !card || window.matchMedia(WIDE).matches) return;
    view.reveal([selected.longitude, selected.latitude], container.current.clientHeight - card.offsetHeight);
  }, [view, selected]);

  return { selected, select, selectPoint };
}
