import { useState } from 'preact/hooks';

import { favoritesStore } from './favorites';
import type { Location } from './types';

/**
 * "Add to favorites" with the near-duplicate confirmation: `add` saves, or leaves the place in `pending` next to the
 * favorite it is close to until `confirm` or `cancel`. `onAdded` is called after saving.
 */
export function useAddFavorite(onAdded?: (place: Location) => void) {
  const [pending, setPending] = useState<{ place: Location; near: Location } | null>(null);
  const save = (place: Location) => {
    favoritesStore.add(place);
    setPending(null);
    onAdded?.(place);
  };
  return {
    pending,
    add: (place: Location) => {
      const near = favoritesStore.findNear(place);
      if (near) setPending({ place, near });
      else save(place);
    },
    confirm: () => save(pending.place),
    cancel: () => setPending(null),
  };
}
