import { describe, it, expect } from 'vitest';
import { EcologySystem } from '../../src/core/ecology';
import { TerrainGrid } from '../../src/core/terrain';
import { CellType } from '../../src/core/types';

describe('EcologySystem', () => {
  function makeTerrain() {
    const t = new TerrainGrid(20, 20);
    for (let y = 8; y <= 12; y++)
      for (let x = 8; x <= 12; x++) {
        t.setCellType(x, y, CellType.Solid);
        t.setDepth(x, y, -3);
      }
    return t;
  }

  it('initializes seaweed on solid/adjacent cells', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    const density = eco.getSeaweedDensity(8, 8);
    expect(density).toBeGreaterThan(0);
  });

  it('plankton grid initializes to zero', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    const plankton = eco.getPlanktonGrid();
    expect(plankton.length).toBe(20 * 20);
    const total = plankton.reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });

  it('seaweed produces plankton over time', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    const zeroVx = new Float32Array(20 * 20);
    const zeroVy = new Float32Array(20 * 20);
    eco.update(100, 20, zeroVx, zeroVy);
    const plankton = eco.getPlanktonGrid();
    const total = plankton.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
  });

  it('plankton advects with velocity field', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    eco.setPlanktonAt(10, 10, 0.5);
    const vx = new Float32Array(20 * 20).fill(0.01);
    const vy = new Float32Array(20 * 20);
    eco.update(10, 20, vx, vy);
    const eastern = eco.getPlanktonAt(12, 10);
    expect(eastern).toBeGreaterThan(0);
  });

  it('plankton density is clamped to [0, 1]', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    eco.setPlanktonAt(5, 5, 1.5);
    expect(eco.getPlanktonAt(5, 5)).toBeLessThanOrEqual(1.0);
    eco.setPlanktonAt(5, 5, -0.5);
    expect(eco.getPlanktonAt(5, 5)).toBeGreaterThanOrEqual(0);
  });
});
