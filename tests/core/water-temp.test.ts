import { describe, it, expect } from 'vitest';
import { WaterTempSystem } from '../../src/core/water-temp';
import { TerrainGrid } from '../../src/core/terrain';

function makeTerrain(): TerrainGrid {
  const t = new TerrainGrid(100, 50);
  for (let y = 0; y < 50; y++)
    for (let x = 0; x < 100; x++)
      t.setDepth(x, y, -15);
  // Shallow reef at (50, 25)
  for (let dy = -5; dy <= 5; dy++)
    for (let dx = -5; dx <= 5; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 5) t.setDepth(50 + dx, 25 + dy, -3 + (-15 + 3) * (d / 5));
    }
  return t;
}

const MONTHLY = [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11];

describe('WaterTempSystem', () => {
  it('returns seasonal surface temp via cosine interpolation', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setDate(new Date(2026, 7, 15)); // August
    sys.setWindSpeed(3);
    const temp = sys.getTemp(0, 0, 0);
    expect(temp).toBeGreaterThan(24);
    expect(temp).toBeLessThan(27);
  });

  it('returns colder temp at depth (thermocline)', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setDate(new Date(2026, 7, 15));
    sys.setWindSpeed(3);
    const surface = sys.getTemp(0, 0, 0);
    const deep = sys.getTemp(0, 0, 20);
    expect(deep).toBeLessThan(surface - 5);
  });

  it('mix layer deepens with high wind', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setDate(new Date(2026, 7, 15));
    sys.setWindSpeed(3);
    const calmAt8m = sys.getTemp(0, 0, 8);
    sys.setWindSpeed(20);
    const windyAt8m = sys.getTemp(0, 0, 8);
    expect(windyAt8m).toBeGreaterThan(calmAt8m);
  });

  it('terrain modifier cools water near shallow reef', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setDate(new Date(2026, 7, 15));
    sys.setWindSpeed(3);
    const nearReef = sys.getTemp(50, 25, 5);
    const openWater = sys.getTemp(0, 0, 5);
    expect(nearReef).toBeLessThan(openWater);
  });

  it('winter is much colder than summer', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setWindSpeed(3);
    sys.setDate(new Date(2026, 0, 15));
    const winter = sys.getTemp(0, 0, 0);
    sys.setDate(new Date(2026, 7, 15));
    const summer = sys.getTemp(0, 0, 0);
    expect(summer - winter).toBeGreaterThan(12);
  });
});
