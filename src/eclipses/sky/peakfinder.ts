/** Highest and lowest altitude accepted by the PeakFinder `alt` parameter, in degrees. */
const MAX_ALTITUDE = 25;
/** Field of view in degrees (PeakFinder accepts 8 to 90). */
const FIELD_OF_VIEW = 60;

/**
 * PeakFinder panorama looking at the Sun at `timeMs`, from the place. Parameters follow the public URL format
 * documented at https://github.com/Fabiz/PeakFinder-API: `lat`, `lng` (4 decimals, about 10 m), `azi` (true azimuth),
 * `alt` (limited to the range PeakFinder accepts), `fov` and `date` (ISO 8601 UTC, to the second). No place name or
 * elevation is sent.
 */
export function peakFinderUrl(
  place: { latitude: number; longitude: number },
  azimuth: number,
  altitude: number,
  timeMs: number,
): string {
  const params = new URLSearchParams({
    lat: place.latitude.toFixed(4),
    lng: place.longitude.toFixed(4),
    azi: azimuth.toFixed(1),
    alt: Math.max(-MAX_ALTITUDE, Math.min(MAX_ALTITUDE, altitude)).toFixed(1),
    fov: String(FIELD_OF_VIEW),
    date: new Date(timeMs).toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });
  return `https://www.peakfinder.com/?${params}`;
}
