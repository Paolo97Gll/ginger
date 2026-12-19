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
import { offlineStore } from './app/offline';
import { Root } from './app/Root';

disableZoomGestures(document);
registerSW({ immediate: true, onOfflineReady: () => offlineStore.markReady() });

render(<Root />, document.getElementById('app'));
