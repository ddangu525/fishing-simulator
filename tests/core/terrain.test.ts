import { describe, it, expect } from 'vitest';
import { TerrainGrid } from '../../src/core/terrain';
import { CellType } from '../../src/core/types';

describe('TerrainGrid', () => {
  it('creates grid with correct dimensions', () => {
    const terrain = new TerrainGrid(10, 5);
    expect(terrain.width).toBe(10);
    expect(terrain.height).toBe(5);
  });

  it('defaults all cells to fluid with 0 depth', () => {
    const terrain = new TerrainGrid(4, 4);
    expect(terrain.getCellType(0, 0)).toBe(CellType.Fluid);
    expect(terrain.getDepth(0, 0)).toBe(0);
  });

  it('sets and gets cell type', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setCellType(1, 1, CellType.Solid);
    expect(terrain.getCellType(1, 1)).toBe(CellType.Solid);
    expect(terrain.getCellType(0, 0)).toBe(CellType.Fluid);
  });

  it('sets and gets depth in cm precision', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setDepth(2, 2, 12.34);
    expect(terrain.getDepth(2, 2)).toBeCloseTo(12.34, 1);
  });

  it('clamps out-of-bounds to edge values', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setDepth(0, 0, 5.0);
    expect(terrain.getDepth(-1, 0)).toBe(terrain.getDepth(0, 0));
    expect(terrain.getDepth(4, 0)).toBe(terrain.getDepth(3, 0));
  });

  it('isSolid returns true for solid cells', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setCellType(1, 1, CellType.Solid);
    expect(terrain.isSolid(1, 1)).toBe(true);
    expect(terrain.isSolid(0, 0)).toBe(false);
  });

  it('getSubmergedCells returns fluid cells below water level', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setDepth(0, 0, 5);
    terrain.setDepth(1, 0, 0.5);
    terrain.setDepth(2, 0, -1);
    const submerged = terrain.getSubmergedCellCount(1.0);
    expect(submerged).toBeGreaterThan(0);
  });

  it('exports terrain flags as Uint8Array for LBM', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setCellType(1, 1, CellType.Solid);
    const flags = terrain.toLBMFlags();
    expect(flags).toBeInstanceOf(Uint8Array);
    expect(flags.length).toBe(16);
    expect(flags[1 * 4 + 1]).toBe(1);
    expect(flags[0]).toBe(0);
  });
});
