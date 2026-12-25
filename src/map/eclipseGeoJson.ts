import { type ContourRing, type EclipsePath, type GeoPoint, type ObscurationContour, unwrap } from '../eclipse';

type Position = [number, number];

const position = ({ longitude, latitude }: GeoPoint): Position => [longitude, latitude];

/** Just inside the latitude where the map cuts its data (85.05 degrees), stretching what is there up to the pole. */
const EDGE_LATITUDE = 85;

const toEdge = ([longitude, latitude]: Position): Position => [
  longitude,
  Math.max(-EDGE_LATITUDE, Math.min(EDGE_LATITUDE, latitude)),
];

const beyondEdge = (point?: GeoPoint) => !point || Math.abs(point.latitude) > EDGE_LATITUDE;

/**
 * Area inside a contour; a ring that goes round a pole is closed along it. The parts of such a ring beyond the edge of
 * the map are replaced by the edge itself: cut there, or going back and forth, they would leave wedges open at the pole.
 */
function zoneRing({ points, pole }: ContourRing): Position[] {
  if (pole === 0) return points.map(position);
  const turn = points[points.length - 1].longitude - points[0].longitude;
  const ring = points
    .filter((point, i) => !beyondEdge(point) || !beyondEdge(points[i - 1]) || !beyondEdge(points[i + 1]))
    .map((point) => toEdge(position(point)));
  const [longitude, latitude] = ring[0];
  ring.push([longitude + turn, latitude], [longitude + turn, pole], [longitude, pole], [longitude, latitude]);
  // The map draws nothing beyond ±540 degrees: bring the middle of the ring within ±180.
  const shift = 360 * Math.round((longitude + turn / 2) / 360);
  return ring.map(([lon, lat]) => [lon - shift, lat]);
}

/** Area between the two limits, closed at its nearest point to the pole when it holds one. */
function bandRing(path: EclipsePath): Position[] {
  const points = [...path.north, ...[...path.south].reverse()];
  const closed = (start: number) => unwrap([...points.slice(start), ...points.slice(0, start + 1)]);
  const ring = closed(0);
  if (Math.abs(ring[ring.length - 1].longitude - ring[0].longitude) < 180) return zoneRing({ points: ring, pole: 0 });
  const pole = path.greatest.latitude < 0 ? -90 : 90;
  const nearest = points.reduce((best, p, i) => (p.latitude * pole > points[best].latitude * pole ? i : best), 0);
  return zoneRing({ points: closed(nearest), pole });
}

/** The parts of a line within the edge of the map: beyond it they would be drawn as an arc around the pole. */
function withinEdge(line: GeoPoint[]): Position[][] {
  const parts: Position[][] = [];
  let part: Position[] = [];
  line.forEach((point, i) => {
    // The first point beyond the edge is kept, on the edge, so that the line reaches it.
    if (!beyondEdge(point) || !beyondEdge(line[i - 1]) || !beyondEdge(line[i + 1])) part.push(toEdge(position(point)));
    if (beyondEdge(point) && part.length) {
      if (part.length > 1) parts.push(part);
      part = beyondEdge(line[i + 1]) ? [] : [toEdge(position(point))];
    }
  });
  if (part.length > 1) parts.push(part);
  return parts;
}

/**
 * The band and the central line of an eclipse, or the point of greatest eclipse when it has none, above the zones of
 * obscuration with their contour lines. `grazing` replaces the band of the eclipses with a single limit.
 */
export function eclipseGeoJson(path: EclipsePath, contours: ObscurationContour[] = [], grazing: ContourRing[] = []) {
  const feature = <G>(kind: string, geometry: G, level?: number) => ({
    type: 'Feature' as const,
    properties: { kind, level },
    geometry,
  });
  const zones = contours.flatMap(({ level, rings }) => [
    feature('zone', { type: 'MultiPolygon' as const, coordinates: rings.map((ring) => [zoneRing(ring)]) }, level),
    feature(
      'contour',
      { type: 'MultiLineString' as const, coordinates: rings.flatMap(({ points }) => withinEdge(points)) },
      level,
    ),
  ]);
  const central = path.central.length
    ? [
        feature('band', {
          type: 'MultiPolygon' as const,
          coordinates: (grazing.length ? grazing.map(zoneRing) : [bandRing(path)]).map((ring) => [ring]),
        }),
        feature('limit', {
          type: 'MultiLineString' as const,
          coordinates: (grazing.length ? grazing.map((ring) => ring.points) : [path.north, path.south]).flatMap(
            withinEdge,
          ),
        }),
        feature('central', { type: 'MultiLineString' as const, coordinates: withinEdge(path.central) }),
      ]
    : [feature('greatest', { type: 'Point' as const, coordinates: position(path.greatest) })];
  return { type: 'FeatureCollection' as const, features: [...zones, ...central] };
}

export type EclipseGeoJson = ReturnType<typeof eclipseGeoJson>;
