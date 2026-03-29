import { describe, it, expect } from 'vitest';
import { getLocation, LOCATIONS } from '../../src/data/locations';

describe('FishingLocation monthly temps', () => {
  it('every location has 12 monthly surface temps', () => {
    for (const loc of LOCATIONS) {
      expect(loc.monthlyTemp).toHaveLength(12);
      for (const t of loc.monthlyTemp) {
        expect(t).toBeGreaterThanOrEqual(5);
        expect(t).toBeLessThanOrEqual(30);
      }
    }
  });

  it('every location has floodDirection in radians', () => {
    for (const loc of LOCATIONS) {
      expect(loc.floodDirection).toBeGreaterThanOrEqual(0);
      expect(loc.floodDirection).toBeLessThan(2 * Math.PI);
    }
  });

  it('getLocation returns location with new fields', () => {
    const geoje = getLocation('geoje')!;
    expect(geoje.monthlyTemp[7]).toBe(26); // August = 26°C
    expect(geoje.floodDirection).toBeCloseTo(Math.PI * 0.75, 1); // ~NW flood
  });
});
