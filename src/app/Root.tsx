import { useEffect } from 'preact/hooks';

import { I18nProvider, resolveLanguage } from '../i18n';
import { App } from './App';
import { locationStore } from './location';
import { useSettings } from './settings';

/** Root of the tree: the language setting feeds the i18n provider; the GPS is resumed at launch and on return to the foreground if it was granted before. */
export function Root() {
  const { language } = useSettings();
  useEffect(() => {
    void locationStore.resumeGps();
    // An installed app is kept alive in the background: coming back after a trip restarts the GPS for a fresh fix.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void locationStore.resumeGps();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  return (
    <I18nProvider language={resolveLanguage(language)}>
      <App />
    </I18nProvider>
  );
}
