import { describe, it, expect } from 'vitest';
import { getDepthVelocity, depthProfileFactor } from '../../src/core/depth-profile';

describe('depthProfileFactor', () => {
  it('surface (ratio=1) returns ~1.0 + wind bonus', () => {
    const factor = depthProfileFactor(1.0, 0);
    expect(factor).toBeCloseTo(1.0, 1);
  });

  it('bottom (ratio=0) returns reduced factor ~0.5', () => {
    const factor = depthProfileFactor(0.0, 0);
    expect(factor).toBeCloseTo(0.5, 1);
  });

  it('mid-depth returns intermediate factor', () => {
    const factor = depthProfileFactor(0.5, 0);
    expect(factor).toBeGreaterThan(0.5);
    expect(factor).toBeLessThan(1.0);
  });

  it('wind adds to surface velocity', () => {
    const noWind = depthProfileFactor(1.0, 0);
    const withWind = depthProfileFactor(1.0, 10);
    expect(withWind).toBeGreaterThan(noWind);
  });

  it('wind has no effect at bottom', () => {
    const noWind = depthProfileFactor(0.0, 0);
    const withWind = depthProfileFactor(0.0, 10);
    expect(withWind).toBeCloseTo(noWind, 2);
  });
});

describe('getDepthVelocity', () => {
  it('returns scaled velocity at given depth', () => {
    const v = getDepthVelocity(1.0, 0.5, -5, -20, 3);
    expect(typeof v.x).toBe('number');
    expect(typeof v.y).toBe('number');
  });
});
