/*
 * Day, twilight and night on the map.
 *
 * The points where the Sun is below an elevation h form a spherical cap: centred on the antisolar point, with an
 * angular radius of 90° − |h|. Each band boundary is such a cap, turned into a GeoJSON polygon in longitude/latitude.
 * The caps are nested, so drawing all of them with the same translucent fill darkens the map step by step.
 */
import { ASTRONOMICAL_ELEVATION, CIVIL_ELEVATION, HORIZON_ELEVATION, NAUTICAL_ELEVATION, sunPosition } from '../engine';

const DEG = Math.PI / 180;
/** One boundary point per degree of bearing. */
const STEPS = 360;

/** Sunrise/sunset and the ends of civil, nautical and astronomical twilight, from the lightest to the darkest. */
export const NIGHT_THRESHOLDS = [HORIZON_ELEVATION, CIVIL_ELEVATION, NAUTICAL_ELEVATION, ASTRONOMICAL_ELEVATION];

/** A point as `[longitude, latitude]` in degrees. */
export type LngLat = [number, number];

/** Reduces a longitude (or a difference of longitudes) to [-180, 180). */
const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** The point of the Earth that has the Sun at the zenith. */
function subsolarPoint(timeMs: number): LngLat {
  const sun = sunPosition(timeMs, { latitude: 0, longitude: 0 });
  return [wrap(-sun.hourAngle), sun.declination];
}

/**
 * Closed ring bounding the cap of angular radius `radius` (degrees, below 90) around `centre`. Longitudes are
 * continuous and may leave ±180 (the map wraps them). A cap that holds a pole is closed along that pole.
 */
export function capRing([centreLon, centreLat]: LngLat, radius: number): LngLat[] {
  const sinLat = Math.sin(centreLat * DEG);
  const cosLat = Math.cos(centreLat * DEG);
  const sinRadius = Math.sin(radius * DEG);
  const cosRadius = Math.cos(radius * DEG);
  const pole = centreLat + radius > 90 ? 90 : centreLat - radius < -90 ? -90 : 0;
  // Around a pole the longitude only grows (south) or only decreases (north) with the bearing.
  const direction = pole > 0 ? -1 : 1;
  const ring: LngLat[] = [];
  let previous = 0;
  for (let i = 0; i <= STEPS; i++) {
    const bearing = ((i % STEPS) * 2 * Math.PI) / STEPS;
    const sinPhi = sinLat * cosRadius + cosLat * sinRadius * Math.cos(bearing);
    const phi = Math.asin(Math.max(-1, Math.min(1, sinPhi)));
    const delta = Math.atan2(Math.sin(bearing) * sinRadius * cosLat, cosRadius - sinLat * sinPhi) / DEG;
    let lon = centreLon + delta;
    if (i > 0) {
      const step = wrap(lon - previous);
      lon = previous + (pole === 0 ? step : direction * ((((direction * step) % 360) + 360) % 360));
    }
    previous = lon;
    ring.push([lon, phi / DEG]);
  }
  if (pole !== 0) ring.push([previous, pole], [ring[0][0], pole], [...ring[0]]);
  return ring;
}

/** The area where the Sun is below `threshold` degrees at an instant. */
export function nightRing(timeMs: number, threshold: number): LngLat[] {
  const [lon, lat] = subsolarPoint(timeMs);
  return capRing([wrap(lon + 180), -lat], 90 + threshold);
}

/** One polygon per threshold, ready for a GeoJSON source. */
export function nightGeoJson(timeMs: number) {
  return {
    type: 'FeatureCollection' as const,
    features: NIGHT_THRESHOLDS.map((threshold) => ({
      type: 'Feature' as const,
      properties: { threshold },
      geometry: { type: 'Polygon' as const, coordinates: [nightRing(timeMs, threshold)] },
    })),
  };
}

/** Latitude from which the north cap of the map is drawn by us: below the edge of the tiles, above any land. */
const CAP_LATITUDE = 84;

/** The area north of {@link CAP_LATITUDE}. */
export function northCap() {
  const ring: LngLat[] = [];
  for (let lon = -180; lon <= 180; lon += 5) ring.push([lon, CAP_LATITUDE]);
  ring.push([180, 90], [-180, 90], [-180, CAP_LATITUDE]);
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } };
}

/** The part of the night polygons over the north cap: whatever lies south of it is flattened onto its edge. */
export function northCapNight(night: ReturnType<typeof nightGeoJson>) {
  return {
    ...night,
    features: night.features.map((feature) => ({
      ...feature,
      geometry: {
        ...feature.geometry,
        coordinates: feature.geometry.coordinates.map((ring) =>
          ring.map(([lon, lat]): LngLat => [lon, Math.max(lat, CAP_LATITUDE)]),
        ),
      },
    })),
  };
}
