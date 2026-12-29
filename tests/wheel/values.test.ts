import { describe, expect, it } from 'vitest';

import { fitFontSize, formatDuration, formatElevation, formatShadow, shadowRatio } from '../../src/wheel/values';

describe('wheel values', () => {
  it('formats the elevation with a sign', () => {
    expect(formatElevation(2.34)).toBe('+2.3');
    expect(formatElevation(-3.04)).toBe('−3.0');
    expect(formatElevation(-0.04)).toBe('0.0');
  });

  it('computes the shadow ratio', () => {
    expect(shadowRatio(45)).toBeCloseTo(1, 9);
    expect(shadowRatio(30)).toBeCloseTo(Math.sqrt(3), 9);
    expect(shadowRatio(0)).toBeNull();
    expect(shadowRatio(-5)).toBeNull();
    expect(formatShadow(null)).toBe('—');
    expect(formatShadow(1)).toBe('1.00');
    expect(formatShadow(12.34)).toBe('12.3');
    expect(formatShadow(shadowRatio(0.1))).toBe('>99');
  });

  it('formats a duration', () => {
    expect(formatDuration(8 * 3600 + 43 * 60)).toBe('8h 43m');
  });

  it('shrinks long values to fit', () => {
    expect(fitFontSize(3, 120, 40)).toBe(40);
    expect(fitFontSize(10, 120, 40)).toBe(12);
    expect(fitFontSize(100, 120, 40)).toBe(9);
  });
});
