import { lazy, Suspense } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';

import { TabBar } from '../components/TabBar';
import { useT } from '../i18n';
import { navigate, parseHash } from './nav';
import { ScreenBoundary } from './ScreenBoundary';
import { TodayTab } from './TodayTab';

// Heavy or secondary tabs are split into their own chunks.
const EclipsesTab = lazy(() => import('./EclipsesTab'));
const EclipseMap = lazy(() => import('./EclipseMap'));
const MapTab = lazy(() => import('./MapTab'));
const CreditsScreen = lazy(() => import('./CreditsScreen'));
const PlacesTab = lazy(() => import('./PlacesTab'));
const SettingsTab = lazy(() => import('./SettingsTab'));

/** Layout shell: navigation and content area (the navigation comes first in the DOM, CSS places it). Screens are selected through the URL hash (`#today/wheel`). */
export function App() {
  const t = useT();
  const [route, setRoute] = useState(() => parseHash(location.hash));

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return (
    <div class="shell">
      <TabBar active={route.tab} onSelect={(id) => navigate(id)} />
      <main class="content">
        <ScreenBoundary route={route}>
          <Suspense fallback={<p class="muted">{t('loading')}</p>}>
            {route.tab === 'today' ? (
              <TodayTab detail={route.detail} />
            ) : route.tab === 'eclipses' ? (
              <EclipsesTab route={route} />
            ) : route.tab === 'map' ? (
              route.eclipse ? (
                <EclipseMap key={route.eclipse} id={route.eclipse} />
              ) : (
                <MapTab />
              )
            ) : route.tab === 'places' ? (
              <PlacesTab />
            ) : route.detail === 'credits' ? (
              <CreditsScreen />
            ) : (
              <SettingsTab />
            )}
          </Suspense>
        </ScreenBoundary>
      </main>
    </div>
  );
}
