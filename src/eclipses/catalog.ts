import type { EclipseRecord } from '../data/eclipses';
import { EclipseCatalog, type EclipseEntry } from '../eclipse';

let shared: EclipseCatalog | undefined;

/** The one catalog of the app (decoded on first use), shared by the tile, the list and the detail. */
export function getCatalog(): EclipseCatalog {
  shared ??= new EclipseCatalog();
  return shared;
}

/** Identifier used in the URL: the calendar date of the greatest eclipse, "2027-08-02" (unique in the catalog). */
export function eclipseId(record: EclipseRecord): string {
  return `${record.year}-${String(record.month).padStart(2, '0')}-${String(record.day).padStart(2, '0')}`;
}

/** Entry of the catalog with that identifier. */
export function findEntry(catalog: EclipseCatalog, id: string): EclipseEntry | undefined {
  return catalog.list().find((entry) => eclipseId(entry.record) === id);
}
