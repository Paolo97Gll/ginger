import { apparentLongitudeAt } from './sun';

/** Equinoxes and solstices of a year, epoch milliseconds (UT). The names follow the calendar month, whatever the hemisphere. */
export interface Seasons {
  marchEquinox: number;
  juneSolstice: number;
  septemberEquinox: number;
  decemberSolstice: number;
}

/** Mean tropical year in days, the Sun's mean motion in longitude is 360 degrees per year. */
const TROPICAL_YEAR_DAYS = 365.2422;
const MS_PER_DAY = 86_400_000;

/** Instant near `guess` where the apparent longitude of the Sun equals `target` degrees (Newton iteration). */
function solveLongitude(guess: number, target: number): number {
  let t = guess;
  for (let i = 0; i < 10; i++) {
    let error = (apparentLongitudeAt(t) - target) % 360;
    if (error >= 180) error -= 360;
    else if (error < -180) error += 360;
    const dt = (error / 360) * TROPICAL_YEAR_DAYS * MS_PER_DAY;
    t -= dt;
    if (Math.abs(dt) < 10) break;
  }
  return t;
}

/**
 * Equinoxes and solstices of a year: the instants where the apparent ecliptic longitude of the Sun is 0, 90, 180 and
 * 270 degrees. Accurate to a few seconds over 1900-2100.
 */
export function seasons(year: number): Seasons {
  const at = (month: number, day: number, target: number) => solveLongitude(Date.UTC(year, month, day, 12), target);
  return {
    marchEquinox: at(2, 20, 0),
    juneSolstice: at(5, 21, 90),
    septemberEquinox: at(8, 22, 180),
    decemberSolstice: at(11, 21, 270),
  };
}
