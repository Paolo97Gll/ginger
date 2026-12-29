import '../eclipses/eclipses.css';

import { lazy, Suspense } from 'preact/compat';
import { useEffect } from 'preact/hooks';

import { findEntry, getCatalog } from '../eclipses/catalog';
import { EclipseDetail } from '../eclipses/EclipseDetail';
import { EclipseList } from '../eclipses/EclipseList';
import { useT } from '../i18n';
import { eclipsePoint } from '../map/request';
import { useLocationState } from './location';
import { goBackTo, type Route } from './nav';
import type { Location } from './types';
import { Welcome } from './Welcome';

const EclipseLive = lazy(() => import('../eclipses/EclipseLive'));

/**
 * Eclipses tab: the catalog list and the detail of one eclipse (two panes on wide screens, one at a time on narrow
 * ones, by CSS), or the full-screen "Eclipse in progress" mode.
 */
export default function EclipsesTab(props: { route: Route }) {
  const t = useT();
  const { location: current, gps } = useLocationState();
  const { eclipse, live, point } = props.route;
  // The detail of a point tapped on the map is for that point, without touching the current place.
  const tapped = point ? eclipsePoint() : null;
  const location = tapped ?? current;
  // A point route without its point must not silently show the current place.
  const lost = point && !tapped;
  useEffect(() => {
    if (lost) window.location.replace(`#map/eclipse/${eclipse}`);
  }, [lost, eclipse]);
  if (lost) return null;
  if (!location) return <Welcome status={gps} />;

  if (live && eclipse) {
    return (
      <Suspense fallback={<p class="muted">{t('loading')}</p>}>
        <LiveScreen id={eclipse} location={location} point={tapped !== null} />
      </Suspense>
    );
  }
  return (
    <div class={eclipse ? 'eclipses has-detail' : 'eclipses'}>
      <EclipseList location={location} selected={eclipse} />
      <div class="eclipse-pane">
        {eclipse ? (
          <EclipseDetail
            key={`${eclipse}|${location.latitude},${location.longitude}`}
            id={eclipse}
            location={location}
            point={tapped !== null}
          />
        ) : (
          <p class="muted eclipse-pane-empty">{t('eclipse.select')}</p>
        )}
      </div>
    </div>
  );
}

/** Live mode of an eclipse; an unknown eclipse, or one the place does not see, shows the detail instead. */
function LiveScreen(props: { id: string; location: Location; point: boolean }) {
  const catalog = getCatalog();
  const entry = findEntry(catalog, props.id);
  const circumstances = entry && catalog.circumstances(entry.index, props.location);
  if (!circumstances?.visible) return <EclipseDetail id={props.id} location={props.location} point={props.point} />;
  return (
    <EclipseLive
      circumstances={circumstances}
      location={props.location}
      onClose={() => goBackTo(`#eclipses/${props.id}${props.point ? '/point' : ''}`)}
    />
  );
}
