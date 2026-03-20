import { describe, it, expect } from 'vitest';
import { solarToLunar, getMoonPhase, createSimTime } from '../../src/core/lunar';

describe('solarToLunar', () => {
  it('converts known date correctly (2024-09-15 ≈ 음력 8/12~13)', () => {
    const lunar = solarToLunar(2024, 9, 15);
    expect(lunar.month).toBe(8);
    expect(lunar.day).toBeGreaterThanOrEqual(12);
    expect(lunar.day).toBeLessThanOrEqual(13);
  });

  it('returns day in 1-30 range', () => {
    const lunar = solarToLunar(2024, 1, 1);
    expect(lunar.day).toBeGreaterThanOrEqual(1);
    expect(lunar.day).toBeLessThanOrEqual(30);
  });
});

describe('getMoonPhase', () => {
  it('returns 0~1 range', () => {
    const phase = getMoonPhase(2024, 9, 15);
    expect(phase).toBeGreaterThanOrEqual(0);
    expect(phase).toBeLessThanOrEqual(1);
  });

  it('full moon near lunar day 15', () => {
    const phase = getMoonPhase(2024, 9, 17);
    expect(phase).toBeGreaterThan(0.4);
    expect(phase).toBeLessThan(0.6);
  });
});

describe('createSimTime', () => {
  it('creates complete SimTime from epoch ms', () => {
    const epoch = new Date(2024, 8, 15, 14, 32).getTime();
    const st = createSimTime(epoch);
    expect(st.year).toBe(2024);
    expect(st.month).toBe(9);
    expect(st.day).toBe(15);
    expect(st.hour).toBe(14);
    expect(st.minute).toBe(32);
    expect(st.lunarMonth).toBeGreaterThan(0);
    expect(st.lunarDay).toBeGreaterThan(0);
    expect(st.moonPhase).toBeGreaterThanOrEqual(0);
  });
});
