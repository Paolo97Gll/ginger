// Small numeric helpers shared by places, cities and eclipses. No imports: the cities worker loads this module.

/** Mean radius of the Earth. */
export const EARTH_RADIUS_KM = 6371.0088;

/** Great-circle distance in kilometres (haversine formula), coordinates in degrees. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

const GOLDEN = (Math.sqrt(5) - 1) / 2;

/** Minimum of a unimodal function in [a, b] by golden section search. */
export function goldenMinimum(f: (t: number) => number, a: number, b: number, steps = 50): number {
  let lo = a;
  let hi = b;
  let c = hi - GOLDEN * (hi - lo);
  let d = lo + GOLDEN * (hi - lo);
  let fc = f(c);
  let fd = f(d);
  for (let i = 0; i < steps; i++) {
    if (fc < fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - GOLDEN * (hi - lo);
      fc = f(c);
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + GOLDEN * (hi - lo);
      fd = f(d);
    }
  }
  return (lo + hi) / 2;
}
