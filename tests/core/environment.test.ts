import { describe, it, expect } from 'vitest';
import { EnvironmentSystem } from '../../src/core/environment';
import { TerrainGrid } from '../../src/core/terrain';

function makeTerrain(): TerrainGrid {
  const t = new TerrainGrid(100, 50);
  for (let y = 0; y < 50; y++)
    for (let x = 0; x < 100; x++)
      t.setDepth(x, y, -15);
  return t;
}

const MONTHLY = [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11];

describe('EnvironmentSystem', () => {
  it('provides water temperature through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.onDateChange(new Date(2026, 7, 15));
    env.onWeatherUpdate(3, 1015);
    const temp = env.getWaterTemp(25, 25, 5);
    expect(temp).toBeGreaterThan(15);
    expect(temp).toBeLessThan(30);
  });

  it('provides current vector through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.updateCurrentField(0.01, 'rising');
    const v = env.getCurrentVector(25, 25);
    expect(v).toHaveProperty('vx');
    expect(v).toHaveProperty('vz');
  });

  it('provides pressure trend through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    const trend = env.getPressureTrend(1000000);
    expect(trend).toHaveProperty('current');
    expect(trend).toHaveProperty('delta24h');
    expect(trend.current).toBeGreaterThan(940);
    expect(trend.current).toBeLessThan(1040);
  });

  it('provides sun times through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.onDateChange(new Date(2026, 6, 15));
    const sun = env.getSunTimes();
    expect(sun.rise).toBeGreaterThan(4);
    expect(sun.rise).toBeLessThan(8);
    expect(sun.set).toBeGreaterThan(18);
    expect(sun.set).toBeLessThan(21);
  });

  it('provides seaweed temperature multiplier', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.onDateChange(new Date(2026, 7, 15)); // August ~26°C
    env.onWeatherUpdate(3, 1015);
    const summerMult = env.getSeaweedTempMultiplier();
    expect(summerMult).toBeGreaterThan(0);
    expect(summerMult).toBeLessThanOrEqual(1);

    env.onDateChange(new Date(2026, 3, 15)); // April ~14°C
    env.onWeatherUpdate(3, 1015);
    const springMult = env.getSeaweedTempMultiplier();
    expect(springMult).toBeGreaterThan(summerMult);
  });

  it('getVelocityArrays returns typed arrays', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.updateCurrentField(0.01, 'rising');
    const { vx, vz } = env.getVelocityArrays();
    expect(vx).toBeInstanceOf(Float32Array);
    expect(vz).toBeInstanceOf(Float32Array);
  });
});
