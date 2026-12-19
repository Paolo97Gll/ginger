import { useEffect } from 'preact/hooks';

import { I18nProvider, resolveLanguage } from '../i18n';
import { App } from './App';
import { locationStore } from './location';
import { useSettings } from './settings';

/** Root of the tree: the language setting feeds the i18n provider; the GPS is resumed if it was granted before. */
export function Root() {
  const { language } = useSettings();
  useEffect(() => {
    void locationStore.resumeGps();
  }, []);
  return (
    <I18nProvider language={resolveLanguage(language)}>
      <App />
    </I18nProvider>
  );
}
