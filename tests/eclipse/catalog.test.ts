import { describe, expect, it } from 'vitest';

import { getEclipseRecords } from '../../src/data/eclipses';
import { EclipseCatalog, eclipseCategory, localCircumstances, matchesFilter, mayBeVisible } from '../../src/eclipse';

const places = {
  rome: { latitude: 41.9028, longitude: 12.4964, elevation: 21 },
  reykjavik: { latitude: 64.15, longitude: -21.94 },
  sydney: { latitude: -33.87, longitude: 151.21 },
  southPole: { latitude: -90, longitude: 0 },
  fiji: { latitude: -17.7, longitude: 178.1 },
};

describe('EclipseCatalog', () => {
  const catalog = new EclipseCatalog();
  const records = getEclipseRecords();

  it('lists the eclipses chronologically and filters them by type, hybrids being total and annular', () => {
    const all = catalog.list();
    expect(all).toHaveLength(records.length);
    for (let i = 1; i < all.length; i++) expect(all[i].index).toBeGreaterThan(all[i - 1].index);
    const count = (category: string) => all.filter((e) => e.category === category).length;
    expect(count('hybrid')).toBeGreaterThan(0);
    expect(catalog.list('total')).toHaveLength(count('total') + count('hybrid'));
    expect(catalog.list('annular')).toHaveLength(count('annular') + count('hybrid'));
    expect(catalog.list('partial')).toHaveLength(count('partial'));
    expect(count('total') + count('annular') + count('hybrid') + count('partial')).toBe(records.length);
  });

  it('matches a category against a type filter', () => {
    expect(matchesFilter('hybrid', 'total')).toBe(true);
    expect(matchesFilter('hybrid', 'annular')).toBe(true);
    expect(matchesFilter('hybrid', 'partial')).toBe(false);
    expect(matchesFilter('total', 'annular')).toBe(false);
    expect(matchesFilter('partial', 'all')).toBe(true);
  });

  it('keeps only the eclipses not over yet, four hours after the maximum', () => {
    const e = catalog.list().find((x) => x.record.year === 2027 && x.record.month === 8);
    const max = Date.UTC(2027, 7, 2, 10, 7);
    const ids = (now: number) => catalog.upcoming(now).map((x) => x.index);
    expect(ids(max + 2 * 3_600_000)).toContain(e.index);
    expect(ids(max + 5 * 3_600_000)).not.toContain(e.index);
    expect(catalog.upcoming(Date.UTC(2201, 0, 1))).toHaveLength(0);
  });

  it('keeps an eclipse until the last local contact, over three hours after the maximum', () => {
    const e = catalog.list().find((x) => x.record.year === 2030 && x.record.month === 6);
    const place = { latitude: 20, longitude: 140 };
    const last = catalog.circumstances(e.index, place).c4.time;
    expect(catalog.upcoming(last).map((x) => x.index)).toContain(e.index);
    expect(catalog.next(place, last).entry.index).toBe(e.index);
  });

  it('maps the catalog sub-types to their category', () => {
    const types = new Map(records.map((r) => [r.type, eclipseCategory(r)]));
    for (const [type, category] of types) {
      const expected = { T: 'total', A: 'annular', H: 'hybrid', P: 'partial' }[type.charAt(0)];
      expect(category, type).toBe(expected);
    }
    expect(types.get('Tm')).toBe('total');
    expect(types.get('H3')).toBe('hybrid');
  });

  it('never rejects with the pre-screen an eclipse that is visible', () => {
    let visible = 0;
    for (const place of Object.values(places)) {
      for (const record of records) {
        const full = localCircumstances(record, place);
        if (full.visible) {
          visible++;
          expect(mayBeVisible(record, place), `${record.year}-${record.month}-${record.day}`).toBe(true);
        }
      }
    }
    expect(visible).toBeGreaterThan(100);
  });

  it('answers visibility lazily and consistently with the full computation', () => {
    const fresh = new EclipseCatalog();
    for (const entry of fresh.list()) {
      expect(fresh.isVisible(entry.index, places.rome)).toBe(localCircumstances(entry.record, places.rome).visible);
    }
  });

  it('caches the circumstances for the last place and drops them when the place changes', () => {
    const fresh = new EclipseCatalog();
    const a = fresh.circumstances(10, places.rome);
    expect(fresh.circumstances(10, places.rome)).toBe(a);
    const b = fresh.circumstances(10, places.sydney);
    expect(b).not.toBe(a);
    expect(fresh.circumstances(10, places.rome)).not.toBe(a);
    expect(fresh.circumstances(10, places.rome)).toEqual(a);
  });

  it('finds the next visible eclipse and nothing visible is skipped', () => {
    const now = Date.UTC(2026, 11, 19);
    for (const place of [places.rome, places.reykjavik, places.sydney, places.fiji]) {
      const next = catalog.next(place, now);
      expect(next).not.toBeNull();
      expect(next.circumstances.visible).toBe(true);
      expect(next.circumstances.c4.time).toBeGreaterThanOrEqual(now);
      for (const record of records) {
        if (record.year > next.entry.record.year) break;
        if (record === next.entry.record) continue;
        const c = localCircumstances(record, place);
        if (c.visible && c.c4.time >= now) expect(c.c1.time).toBeGreaterThan(next.circumstances.c1.time);
      }
    }
  });

  it('honours the type filter and returns null after the last eclipse', () => {
    const now = Date.UTC(2026, 11, 19);
    const total = catalog.next(places.reykjavik, now, 'total');
    expect(total.entry.category).toBe('total');
    expect(catalog.next(places.rome, Date.UTC(2201, 0, 1))).toBeNull();
  });

  it('screens the whole catalog for a place fast', () => {
    const start = performance.now();
    const fresh = new EclipseCatalog();
    for (const entry of fresh.list()) mayBeVisible(entry.record, places.rome);
    expect(performance.now() - start).toBeLessThan(200);
    const count = fresh.list().filter((e) => fresh.isVisible(e.index, places.rome)).length;
    expect(count).toBeGreaterThan(20);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
