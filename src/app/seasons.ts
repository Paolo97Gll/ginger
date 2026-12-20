import { type Seasons, seasons } from '../engine';

/** Last year the season instants are reliable to a few seconds; later ones are shown as dates only. */
export const ACCURATE_UNTIL_YEAR = 2100;

export type SeasonName = 'spring' | 'summer' | 'autumn' | 'winter';

/** One equinox or solstice, with the season it starts. */
export interface SeasonRow {
  /** Season that begins at this event, which depends on the hemisphere. */
  season: SeasonName;
  /** Epoch ms (UT). */
  time: number;
  /** Length of the season that begins here, in ms. */
  durationMs: number;
  /** The event is past {@link ACCURATE_UNTIL_YEAR}: show only the date. */
  approximate: boolean;
  /** The season length involves an approximate event. */
  durationApproximate: boolean;
}

const NORTH: SeasonName[] = ['spring', 'summer', 'autumn', 'winter'];
const SOUTH: SeasonName[] = ['autumn', 'winter', 'spring', 'summer'];

/** True when the instant is past {@link ACCURATE_UNTIL_YEAR}. */
export const isApproximate = (time: number) => new Date(time).getUTCFullYear() > ACCURATE_UNTIL_YEAR;

/**
 * The four events of a year in calendar order (March, June, September, December), named for the hemisphere of
 * `latitude`. The December solstice's season ends at the March equinox of the next year.
 */
export function seasonRows(year: number, latitude: number, current: Seasons = seasons(year)): SeasonRow[] {
  const next = seasons(year + 1);
  const times = [current.marchEquinox, current.juneSolstice, current.septemberEquinox, current.decemberSolstice];
  const ends = [current.juneSolstice, current.septemberEquinox, current.decemberSolstice, next.marchEquinox];
  const names = latitude >= 0 ? NORTH : SOUTH;
  return times.map((time, i) => ({
    season: names[i],
    time,
    durationMs: ends[i] - time,
    approximate: isApproximate(time),
    durationApproximate: isApproximate(time) || isApproximate(ends[i]),
  }));
}

/** Where an event stands relative to `instant`: already happened (`remainingMs` is 0) or still to come. */
export function seasonStatus(time: number, instant: number): { past: boolean; remainingMs: number } {
  return { past: time <= instant, remainingMs: Math.max(0, time - instant) };
}
