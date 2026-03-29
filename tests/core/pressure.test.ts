import { describe, it, expect } from 'vitest';
import { PressureSystem } from '../../src/core/pressure';

describe('PressureSystem', () => {
  it('same seed produces same pressure at same time', () => {
    const a = new PressureSystem(12345);
    const b = new PressureSystem(12345);
    const t = 1000000;
    expect(a.getPressure(t)).toBe(b.getPressure(t));
  });

  it('different seeds produce different pressure', () => {
    const a = new PressureSystem(11111);
    const b = new PressureSystem(99999);
    const t = 1000000;
    expect(a.getPressure(t)).not.toBe(b.getPressure(t));
  });

  it('pressure stays within realistic range (940-1040 hPa)', () => {
    const sys = new PressureSystem(42);
    for (let day = 0; day < 30; day++) {
      const t = day * 86400;
      const p = sys.getPressure(t);
      expect(p).toBeGreaterThan(940);
      expect(p).toBeLessThan(1040);
    }
  });

  it('delta24h reflects 24-hour change', () => {
    const sys = new PressureSystem(42);
    const t = 5 * 86400;
    const { current, delta24h } = sys.getTrend(t);
    const yesterday = sys.getPressure(t - 86400);
    expect(delta24h).toBeCloseTo(current - yesterday, 1);
  });

  it('pressure changes smoothly (no jumps > 5 hPa per hour)', () => {
    const sys = new PressureSystem(42);
    for (let hour = 0; hour < 720; hour++) {
      const t1 = hour * 3600;
      const t2 = (hour + 1) * 3600;
      const diff = Math.abs(sys.getPressure(t2) - sys.getPressure(t1));
      expect(diff).toBeLessThan(5);
    }
  });

  it('scenario transitions are smooth (cosine interpolation)', () => {
    const sys = new PressureSystem(42);
    for (let t = 0; t < 10 * 86400; t += 10) {
      const p1 = sys.getPressure(t);
      const p2 = sys.getPressure(t + 10);
      expect(Math.abs(p2 - p1)).toBeLessThan(1);
    }
  });
});
