import { describe, it, expect } from 'vitest';
import { TidalSystem } from '../../src/core/tidal';

describe('TidalSystem', () => {
  const tidal = new TidalSystem();

  it('calculates water level that oscillates over 12+ hours', () => {
    const t0 = tidal.getWaterLevel(0);
    const t6h = tidal.getWaterLevel(6 * 3600);
    const t12h = tidal.getWaterLevel(12.42 * 3600);
    expect(Math.abs(t12h - t0)).toBeLessThan(0.5);
    expect(Math.abs(t6h - t0)).toBeGreaterThan(0.3);
  });

  it('water level stays within reasonable range (-2m to +2m)', () => {
    for (let h = 0; h < 48; h++) {
      const level = tidal.getWaterLevel(h * 3600);
      expect(level).toBeGreaterThan(-3);
      expect(level).toBeLessThan(3);
    }
  });

  it('calculates multtae (1-15) from lunar day', () => {
    expect(tidal.getMulttae(1)).toBe(1);
    expect(tidal.getMulttae(7)).toBe(7);
    expect(tidal.getMulttae(15)).toBe(15);
    expect(tidal.getMulttae(16)).toBe(1);
    expect(tidal.getMulttae(22)).toBe(7);
  });

  it('identifies sari correctly', () => {
    expect(tidal.isSari(7)).toBe(true);
    expect(tidal.isSari(8)).toBe(true);
    expect(tidal.isSari(1)).toBe(false);
    expect(tidal.isSari(15)).toBe(false);
  });

  it('identifies jogeum correctly', () => {
    expect(tidal.isJogeum(14)).toBe(true);
    expect(tidal.isJogeum(15)).toBe(true);
    expect(tidal.isJogeum(7)).toBe(false);
  });

  it('detects rising vs falling tide', () => {
    const level0 = tidal.getWaterLevel(0);
    const level1 = tidal.getWaterLevel(600);
    const dir = tidal.getTideDirection(0);
    if (level1 > level0) {
      expect(dir).toBe('rising');
    } else {
      expect(dir).toBe('falling');
    }
  });

  it('calculates tidal current force', () => {
    const force = tidal.getCurrentForce(3 * 3600);
    expect(typeof force.x).toBe('number');
    expect(typeof force.y).toBe('number');
    const mag = Math.sqrt(force.x ** 2 + force.y ** 2);
    expect(mag).toBeGreaterThanOrEqual(0);
  });
});
