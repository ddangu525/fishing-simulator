import { describe, it, expect } from 'vitest';
import {
  computeTempScale,
  computeTempDepthSteering,
  computeCurrentResponse,
  computePressureScale,
  computePressureDepthOffset,
  updateEnergy,
  computeEnergyScale,
} from '../../src/core/fish-environment';

// Task 1: Temperature Modifier
describe('computeTempScale', () => {
  it('returns 1.0 when temperature is within comfort range', () => {
    expect(computeTempScale(20, 15, 23)).toBe(1.0);
  });
  it('returns 0.6 when temperature is in marginal range (±3°C)', () => {
    expect(computeTempScale(25, 15, 23)).toBe(0.6);
    expect(computeTempScale(13, 15, 23)).toBe(0.6);
  });
  it('returns 0.3 when temperature is in stress range (>±3°C)', () => {
    expect(computeTempScale(28, 15, 23)).toBe(0.3);
    expect(computeTempScale(10, 15, 23)).toBe(0.3);
  });
  it('returns 1.0 at exact boundary', () => {
    expect(computeTempScale(15, 15, 23)).toBe(1.0);
    expect(computeTempScale(23, 15, 23)).toBe(1.0);
  });
});

describe('computeTempDepthSteering', () => {
  it('returns 0 when current temp is best option', () => {
    const steering = computeTempDepthSteering(19, 15, 24, 15, 23);
    expect(steering).toBe(0);
  });
  it('steers upward (positive) when warmer water above is more comfortable', () => {
    const steering = computeTempDepthSteering(25, 20, 27, 15, 23);
    expect(steering).toBeGreaterThan(0);
  });
  it('steers downward (negative) when cooler water below is more comfortable', () => {
    const steering = computeTempDepthSteering(12, 10, 16, 15, 23);
    expect(steering).toBeLessThan(0);
  });
});

// Task 2: Current Modifier
describe('computeCurrentResponse', () => {
  it('weak fish (speed<=4) flee from strong current', () => {
    const result = computeCurrentResponse(0.5, 0, 3, 0, 0);
    expect(result.steerX).toBeLessThan(0);
    expect(result.driftScale).toBe(1.5);
  });
  it('weak fish accept mild current', () => {
    const result = computeCurrentResponse(0.1, 0, 3, 0, 0);
    expect(result.steerX).toBe(0);
    expect(result.driftScale).toBe(1.5);
  });
  it('medium fish (speed 5-6) use default drift', () => {
    const result = computeCurrentResponse(0.5, 0, 5, 1, 0);
    expect(result.steerX).toBe(0);
    expect(result.driftScale).toBe(1.0);
  });
  it('fast fish (speed>=7) get speed bonus when moving with current', () => {
    const result = computeCurrentResponse(0.5, 0, 8, 1, 0);
    expect(result.speedBonus).toBeGreaterThan(1.0);
    expect(result.driftScale).toBe(0.7);
  });
  it('fast fish get no bonus when moving against current', () => {
    const result = computeCurrentResponse(0.5, 0, 8, -1, 0);
    expect(result.speedBonus).toBe(1.0);
  });
});

// Task 3: Pressure Modifier
describe('computePressureScale', () => {
  it('returns 1.5 for pressure crash (delta < -8)', () => {
    expect(computePressureScale(-10)).toBe(1.5);
  });
  it('returns 1.3 for pressure drop (delta < -3)', () => {
    expect(computePressureScale(-5)).toBe(1.3);
  });
  it('returns 1.0 for stable pressure (-3 to +3)', () => {
    expect(computePressureScale(0)).toBe(1.0);
    expect(computePressureScale(2)).toBe(1.0);
    expect(computePressureScale(-2)).toBe(1.0);
  });
  it('returns 0.6 for pressure rise (delta > +3)', () => {
    expect(computePressureScale(5)).toBe(0.6);
  });
});

describe('computePressureDepthOffset', () => {
  it('returns +2 for crash', () => {
    expect(computePressureDepthOffset(-10)).toBe(2);
  });
  it('returns +1 for drop', () => {
    expect(computePressureDepthOffset(-5)).toBe(1);
  });
  it('returns 0 for stable', () => {
    expect(computePressureDepthOffset(0)).toBe(0);
  });
  it('returns -2 for rise', () => {
    expect(computePressureDepthOffset(5)).toBe(-2);
  });
});

// Task 4: Energy System
describe('updateEnergy', () => {
  it('drains base metabolism', () => {
    const result = updateEnergy(0.7, 1.0, {
      isAgainstCurrent: false,
      isTempStress: false,
      isHunting: false,
      isFeeding: false,
      isResting: false,
    });
    expect(result).toBeCloseTo(0.7 - 0.001, 5);
  });
  it('drains extra when swimming against current', () => {
    const result = updateEnergy(0.7, 1.0, {
      isAgainstCurrent: true,
      isTempStress: false,
      isHunting: false,
      isFeeding: false,
      isResting: false,
    });
    expect(result).toBeCloseTo(0.7 - 0.001 - 0.003, 5);
  });
  it('drains extra during temperature stress', () => {
    const result = updateEnergy(0.7, 1.0, {
      isAgainstCurrent: false,
      isTempStress: true,
      isHunting: false,
      isFeeding: false,
      isResting: false,
    });
    expect(result).toBeCloseTo(0.7 - 0.001 - 0.002, 5);
  });
  it('drains extra when hunting', () => {
    const result = updateEnergy(0.7, 1.0, {
      isAgainstCurrent: false,
      isTempStress: false,
      isHunting: true,
      isFeeding: false,
      isResting: false,
    });
    expect(result).toBeCloseTo(0.7 - 0.001 - 0.002, 5);
  });
  it('recovers when feeding', () => {
    const result = updateEnergy(0.5, 1.0, {
      isAgainstCurrent: false,
      isTempStress: false,
      isHunting: false,
      isFeeding: true,
      isResting: false,
    });
    expect(result).toBeGreaterThan(0.5);
  });
  it('recovers when resting in comfort zone', () => {
    const result = updateEnergy(0.5, 1.0, {
      isAgainstCurrent: false,
      isTempStress: false,
      isHunting: false,
      isFeeding: false,
      isResting: true,
    });
    expect(result).toBeCloseTo(0.5 - 0.001 + 0.001, 5);
  });
  it('clamps to 0-1 range', () => {
    expect(
      updateEnergy(0.001, 10.0, {
        isAgainstCurrent: true,
        isTempStress: true,
        isHunting: true,
        isFeeding: false,
        isResting: false,
      })
    ).toBe(0);
    expect(
      updateEnergy(0.999, 1.0, {
        isAgainstCurrent: false,
        isTempStress: false,
        isHunting: false,
        isFeeding: true,
        isResting: true,
      })
    ).toBeLessThanOrEqual(1.0);
  });
});

describe('computeEnergyScale', () => {
  it('returns 1.0 for high energy (>=0.5)', () => {
    expect(computeEnergyScale(0.8)).toBe(1.0);
    expect(computeEnergyScale(0.5)).toBe(1.0);
  });
  it('returns 0.7 for medium energy (0.2-0.5)', () => {
    expect(computeEnergyScale(0.3)).toBe(0.7);
  });
  it('returns 0.3 for low energy (<0.2)', () => {
    expect(computeEnergyScale(0.1)).toBe(0.3);
  });
});
