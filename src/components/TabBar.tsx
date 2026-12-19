import { useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { icons } from './Icons';

export const tabs = ['today', 'eclipses', 'map', 'places', 'settings'] as const;
export type TabId = (typeof tabs)[number];

/** Main navigation with the five sections: a bottom bar on narrow screens, a side rail on wide ones (CSS only). */
export function TabBar(props: { active: TabId; onSelect: (tab: TabId) => void }) {
  const t = useT();
  return (
    <nav class="tabbar" aria-label={t('nav.main')}>
      <span class="brand" aria-hidden="true">
        Ginger
      </span>
      {tabs.map((tab) => (
        <button
          key={tab}
          class="tab"
          aria-current={tab === props.active ? 'page' : undefined}
          onClick={() => props.onSelect(tab)}
        >
          {icons[tab]}
          <span>{t(`tab.${tab}` as TranslationKey)}</span>
        </button>
      ))}
    </nav>
  );
}
