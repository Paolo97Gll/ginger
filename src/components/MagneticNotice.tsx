import { useT } from '../i18n';

/** Permanent notice shown while the north setting is magnetic but the screen had to fall back to true north. */
export function MagneticNotice(props: { show: boolean }) {
  const t = useT();
  return props.show ? (
    <p class="notice" role="status">
      {t('north.fallback')}
    </p>
  ) : null;
}
