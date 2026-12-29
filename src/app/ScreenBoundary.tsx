import type { ComponentChildren } from 'preact';
import { useEffect, useErrorBoundary } from 'preact/hooks';

import { useT } from '../i18n';

/** Shows a reload offer instead of a screen that failed (a chunk that did not load); a new route tries again. */
export function ScreenBoundary(props: { route: unknown; children: ComponentChildren }) {
  const t = useT();
  const [error, reset] = useErrorBoundary();
  useEffect(reset, [props.route]);
  if (!error) return <>{props.children}</>;
  return (
    <div class="card" role="alert">
      <h2>{t('error.screen')}</h2>
      <div class="welcome-actions">
        <button class="btn btn-primary" onClick={() => location.reload()}>
          {t('error.reload')}
        </button>
      </div>
    </div>
  );
}
