import { type TabId, tabs } from '../components/TabBar';

/** Detail screens reachable from a tab, as in `#today/wheel`. */
export type DetailId = 'wheel' | 'year' | 'credits';

/** Current screen parsed from the URL hash. */
export interface Route {
  tab: TabId;
  detail?: DetailId;
  /** Eclipse shown by `#eclipses/<YYYY-MM-DD>` or `#map/eclipse/<YYYY-MM-DD>` (date of the greatest eclipse). */
  eclipse?: string;
  /** True for the "Eclipse in progress" screen, `#eclipses/<YYYY-MM-DD>/live`. */
  live?: boolean;
  /** True for the eclipse screens of a point tapped on the map, `#eclipses/<date>/point[/live]`. */
  point?: boolean;
}

const ECLIPSE_ID = /^\d{4}-\d{2}-\d{2}$/;

let navigated = false;

/** Parses `#<tab>`, `#today/wheel`, `#today/year`, `#settings/credits`, `#map/eclipse/<date>` or `#eclipses/<date>[/point][/live]`; unknown hashes go to Today. */
export function parseHash(hash: string): Route {
  const [tab, detail, extra, more] = hash.replace(/^#/, '').split('/');
  if (!tabs.includes(tab as TabId)) return { tab: 'today' };
  if (tab === 'eclipses' && ECLIPSE_ID.test(detail ?? '')) {
    const point = extra === 'point';
    const live = (point ? more : extra) === 'live';
    return { tab, eclipse: detail, ...(point && { point }), ...(live && { live }) };
  }
  if (tab === 'map' && detail === 'eclipse' && ECLIPSE_ID.test(extra ?? '')) return { tab, eclipse: extra };
  if (tab === 'today' && (detail === 'wheel' || detail === 'year')) return { tab: 'today', detail };
  if (tab === 'settings' && detail === 'credits') return { tab: 'settings', detail };
  return { tab: tab as TabId };
}

/** Navigates by hash, so the browser back button returns to the previous screen. */
export function navigate(hash: string): void {
  navigated = true;
  location.hash = hash;
}

/** Back from a detail screen: the history entry we pushed, or Today when the detail was opened directly. */
export function goBack(): void {
  if (navigated) history.back();
  else location.replace('#today');
}

/** Like {@link goBack}, for screens whose parent is not Today (the eclipse screens). */
export function goBackTo(hash: string): void {
  if (navigated) history.back();
  else location.replace(hash);
}
