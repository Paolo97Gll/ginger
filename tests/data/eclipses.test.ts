import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { eclipseDataMeta, getEclipseRecords } from '../../src/data/eclipses';

const ASSET = fileURLToPath(new URL('../../src/data/eclipses/eclipses.json', import.meta.url));
const records = getEclipseRecords();
const find = (year: number, month: number, day: number) =>
  records.find((r) => r.year === year && r.month === month && r.day === day);

describe('eclipse dataset', () => {
  it('holds the 463 eclipses of 2000-2200 in chronological order', () => {
    expect(records).toHaveLength(463);
    expect(records[0].year).toBe(2000);
    expect(records[records.length - 1].year).toBe(2200);
    const keys = records.map((r) => r.year * 10000 + r.month * 100 + r.day);
    for (let i = 1; i < keys.length; i++) expect(keys[i]).toBeGreaterThan(keys[i - 1]);
  });

  it('is decoded once and cached', () => {
    expect(getEclipseRecords()).toBe(records);
  });

  it('keeps the raw JSON within the size budget', () => {
    expect(readFileSync(ASSET).length).toBeLessThan(130_000);
  });

  it('carries the attribution', () => {
    expect(eclipseDataMeta.attribution).toBe("Eclipse Predictions by Fred Espenak (NASA's GSFC)");
    expect(eclipseDataMeta.source).toContain('eclipse.gsfc.nasa.gov');
    expect(eclipseDataMeta.columns).toContain('tan_f1');
  });

  it('has a well-formed record shape', () => {
    for (const r of records) {
      expect(r.x).toHaveLength(4);
      expect(r.y).toHaveLength(4);
      for (const poly of [r.d, r.mu, r.l1, r.l2]) expect(poly).toHaveLength(3);
      for (const v of [...r.x, ...r.y, ...r.d, ...r.mu, ...r.l1, ...r.l2, r.tanF1, r.tanF2, r.gamma, r.magnitude]) {
        expect(Number.isFinite(v)).toBe(true);
      }
      expect(r.type).toMatch(/^[TAHP]/);
      expect(r.tanF1).toBeGreaterThan(r.tanF2);
    }
  });

  it('has polynomials valid for plus and minus 3 hours around an integer t0', () => {
    for (const r of records) {
      expect(r.tmin).toBe(-3);
      expect(r.tmax).toBe(3);
      expect(Number.isInteger(r.t0)).toBe(true);
      expect(r.t0).toBeGreaterThanOrEqual(0);
      expect(r.t0).toBeLessThanOrEqual(24);
      // The greatest eclipse lies inside the validity window.
      expect(Math.abs(r.tdGe / 3600 - r.t0)).toBeLessThanOrEqual(3);
    }
  });

  it('moves t0 to 24 h for eclipses just before midnight', () => {
    const r = find(2002, 6, 10);
    expect(r.t0).toBe(24);
    expect(r.tdGe).toBe(85522);
  });

  it('counts the main kinds', () => {
    const kinds = new Map<string, number>();
    for (const r of records) kinds.set(r.type[0], (kinds.get(r.type[0]) ?? 0) + 1);
    expect(Object.fromEntries(kinds)).toEqual({ P: 160, A: 159, T: 133, H: 11 });
  });

  it('matches the total eclipse of 2026-08-12', () => {
    const r = find(2026, 8, 12);
    expect(r.type).toBe('T');
    expect(r.t0).toBe(18);
    expect(r.tdGe).toBe(17 * 3600 + 47 * 60 + 6);
    expect(r.dt).toBe(75.4);
    expect(r.gamma).toBe(0.89774);
    expect(r.magnitude).toBeCloseTo(1.0386, 4);
    expect(r.x).toEqual([0.475514, 0.5189249, -0.0000773, -0.00000804]);
    expect(r.y).toEqual([0.771183, -0.230168, -0.0001246, 0.00000377]);
    expect(r.d).toEqual([14.79667, -0.012065, -0.000003]);
    expect(r.mu[0]).toBe(88.74779);
    expect(r.l1[0]).toBe(0.537955);
    expect(r.l2[0]).toBe(-0.008142);
    expect(r.tanF1).toBe(0.0046141);
    expect(r.tanF2).toBe(0.0045911);
  });

  it('matches the total eclipse of 2027-08-02', () => {
    const r = find(2027, 8, 2);
    expect(r.type[0]).toBe('T');
    expect(r.t0).toBe(10);
    expect(r.gamma).toBeCloseTo(0.1421, 4);
    expect(r.x[1]).toBeCloseTo(0.5447, 3);
    expect(r.d[0]).toBeCloseTo(17.7625, 3);
    expect(r.mu[0]).toBeCloseTo(328.4225, 3);
  });

  it('matches the total eclipse of 2200-04-14', () => {
    const r = find(2200, 4, 14);
    expect(r.type).toBe('T');
    expect(r.t0).toBe(16);
    expect(r.dt).toBe(442);
    expect(r.gamma).toBeCloseTo(0.5847, 4);
    expect(r.magnitude).toBe(1.01646);
    expect(r.x).toEqual([-0.070228, 0.5351972, 0.0000053, -0.00000791]);
    expect(r.y).toEqual([0.5879, 0.1521348, -0.0000932, -0.00000216]);
    expect(r.l1).toEqual([0.545488, 0.0001073, -0.0000118]);
    expect(r.tanF2).toBe(0.0046425);
  });

  it('has umbral radius sign matching the eclipse kind', () => {
    for (const r of records) {
      if (r.type[0] === 'T') expect(r.l2[0]).toBeLessThan(0);
      if (r.type[0] === 'A') expect(r.l2[0]).toBeGreaterThan(0);
    }
  });
});
