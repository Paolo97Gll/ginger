import tzLookup from '@photostructure/tz-lookup';

const MAX_ETC_HOURS = 12;

/**
 * Fixed-offset zone derived from the longitude (15° per hour), used where the boundary data gives nothing. Note that
 * the sign of the `Etc/GMT` names is inverted: east of Greenwich is `Etc/GMT-N`.
 */
function etcZone(lon: number): string {
  const hours = Math.max(-MAX_ETC_HOURS, Math.min(MAX_ETC_HOURS, Math.round(lon / 15)));
  if (hours === 0) return 'Etc/GMT';
  return hours > 0 ? `Etc/GMT-${hours}` : `Etc/GMT+${-hours}`;
}

/**
 * Returns the IANA timezone identifier at any coordinate on Earth, fully offline. Latitude beyond ±90 is clamped and
 * longitude is wrapped into (-180, 180]; non-finite input throws a RangeError. Over oceans the library already
 * answers `Etc/GMT±N`; the same fixed-offset zone by longitude is the fallback if it cannot answer at all.
 *
 * The data comes from timezone-boundary-builder (ODbL) through `@photostructure/tz-lookup`, which is a compact,
 * simplified version of the boundaries: very close to a border the neighbouring zone may be returned. Import this
 * module with a dynamic `import()` so that the data stays out of the initial bundle.
 */
export function timezoneAt(lat: number, lon: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new RangeError('Invalid coordinates');
  const clampedLat = Math.max(-90, Math.min(90, lat));
  const wrappedLon = 180 - ((((180 - lon) % 360) + 360) % 360);
  try {
    return tzLookup(clampedLat, wrappedLon);
  } catch {
    return etcZone(wrappedLon);
  }
}
