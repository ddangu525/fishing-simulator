// tests/core/current-field.test.ts
import { describe, it, expect } from 'vitest';
import { CurrentField } from '../../src/core/current-field';
import { TerrainGrid } from '../../src/core/terrain';

function makeTerrain(): TerrainGrid {
  const t = new TerrainGrid(100, 50);
  for (let y = 0; y < 50; y++)
    for (let x = 0; x < 100; x++)
      t.setDepth(x, y, -15);
  // Narrow channel walls at x=38-42 and x=48-52 are shallow (-3m)
  for (let x = 38; x <= 42; x++)
    for (let y = 22; y <= 28; y++) t.setDepth(x, y, -3);
  for (let x = 48; x <= 52; x++)
    for (let y = 22; y <= 28; y++) t.setDepth(x, y, -3);
  return t;
}

const FLOOD_DIR = Math.PI; // south

describe('CurrentField', () => {
  it('flood tide flows in floodDirection', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    field.update(0.01, 'rising');
    const v = field.getVector(25, 25);
    expect(v.vz).toBeGreaterThan(0); // flood pushes toward coast (positive z)
  });

  it('ebb tide flows opposite', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    field.update(0.01, 'falling');
    const v = field.getVector(25, 25);
    expect(v.vz).toBeLessThan(0); // ebb flows away from coast (negative z)
  });

  it('slack tide produces near-zero flow', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    field.update(0.0001, 'rising');
    const v = field.getVector(25, 25);
    expect(Math.sqrt(v.vx ** 2 + v.vz ** 2)).toBeLessThan(0.01);
  });

  it('channel accelerates flow', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    field.update(0.01, 'rising');
    const open = field.getVector(25, 25);
    const channel = field.getVector(45, 25);
    expect(Math.sqrt(channel.vx ** 2 + channel.vz ** 2))
      .toBeGreaterThan(Math.sqrt(open.vx ** 2 + open.vz ** 2));
  });

  it('getVector does not throw for valid coords', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    expect(() => field.getVector(0, 0)).not.toThrow();
    expect(() => field.getVector(99, 49)).not.toThrow();
  });
});
