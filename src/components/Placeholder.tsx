import { useT } from '../i18n';
import type { TranslationKey } from '../i18n/en';

/** Placeholder card shown by tabs that are not implemented yet. */
export default function Placeholder(props: { titleKey: TranslationKey }) {
  const t = useT();
  return (
    <section class="card">
      <h2>{t(props.titleKey)}</h2>
      <p class="muted">{t('placeholder.body')}</p>
    </section>
  );
}
