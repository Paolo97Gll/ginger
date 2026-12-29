import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';

import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';

import { disableZoomGestures } from './app/noZoom';
import { offlineStore, reloadWhenNotLive } from './app/offline';
import { Root } from './app/Root';
import { offlineMapStore } from './map/offlineMap';

disableZoomGestures(document);
registerSW({
  immediate: true,
  onOfflineReady: () => offlineStore.markReady(),
  onNeedReload: () => reloadWhenNotLive(),
});

render(<Root />, document.getElementById('app'));
// Downloads for offline use start with the app, whatever the screen, once the first render is out of the way.
setTimeout(() => void offlineMapStore.start(), 1000);
