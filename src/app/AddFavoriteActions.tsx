import type { ComponentChildren } from 'preact';

import { formatPlaceTitle } from '../format';
import { useLanguage, useT } from '../i18n';
import type { useAddFavorite } from './useAddFavorite';

/**
 * Actions row of a card that can add a favorite: `children`, or while {@link useAddFavorite} is waiting for a
 * confirmation the "already close" notice with "Add anyway" and "Cancel".
 */
export function AddFavoriteActions(props: {
  favorite: ReturnType<typeof useAddFavorite>;
  class: string;
  children: ComponentChildren;
}) {
  const t = useT();
  const language = useLanguage();
  const { favorite } = props;
  return (
    <>
      {favorite.pending && (
        <p class="notice" role="status">
          {t('places.duplicate').replace('{name}', formatPlaceTitle(favorite.pending.near, language, t))}
        </p>
      )}
      <div class={props.class}>
        {favorite.pending ? (
          <>
            <button class="btn btn-primary" onClick={favorite.confirm}>
              {t('places.addAnyway')}
            </button>
            <button class="btn btn-secondary" onClick={favorite.cancel}>
              {t('places.cancel')}
            </button>
          </>
        ) : (
          props.children
        )}
      </div>
    </>
  );
}
