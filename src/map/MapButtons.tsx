import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';

import { locationStore, useLocationState } from '../app/location';
import { icons } from '../components/Icons';
import { useT } from '../i18n';
import type { MapView } from './MapView';

/** "My location" on a map: starts the GPS from a tap (its position becomes the current place) and flies there. */
export function useLocate(view: MapView | null) {
  const { location, gps } = useLocationState();
  // True from the tap until the GPS answers.
  const [locating, setLocating] = useState(false);
  const [noPosition, setNoPosition] = useState(false);
  const locate = () => {
    setNoPosition(false);
    setLocating(true);
    locationStore.startGps();
  };
  useEffect(() => {
    if (!locating || gps === 'locating') return;
    setLocating(false);
    if (gps === 'active' && location) view.flyTo([location.longitude, location.latitude], 9);
    else setNoPosition(true);
  }, [locating, gps, location]);
  return { locate, noPosition, clearNoPosition: () => setNoPosition(false) };
}

/** Zoom and position buttons floating over a map, with any other button below them. */
export function MapButtons(props: { view: MapView; onLocate: () => void; children?: ComponentChildren }) {
  const t = useT();
  const { view } = props;
  return (
    <div class="map-buttons">
      <button class="icon-btn" aria-label={t('map.zoomIn')} onClick={() => view.zoomIn()}>
        {icons.plus}
      </button>
      <button class="icon-btn" aria-label={t('map.zoomOut')} onClick={() => view.zoomOut()}>
        {icons.minus}
      </button>
      <button class="icon-btn" aria-label={t('map.locate')} onClick={props.onLocate}>
        {icons.locate}
      </button>
      {props.children}
    </div>
  );
}
