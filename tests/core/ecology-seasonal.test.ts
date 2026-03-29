import { describe, it, expect } from 'vitest';
import { EcologySystem } from '../../src/core/ecology';
import { TerrainGrid } from '../../src/core/terrain';
import { CellType } from '../../src/core/types';

function makeSeaweedTerrain(): TerrainGrid {
  const t = new TerrainGrid(50, 25);
  for (let y = 0; y < 25; y++)
    for (let x = 0; x < 50; x++) {
      t.setDepth(x, y, -10);
      if (x > 40) t.setCellType(x, y, CellType.Solid);
    }
  return t;
}

describe('EcologySystem seasonal growth', () => {
  it('setSeaweedTempMultiplier affects growth rate', () => {
    const vx = new Float32Array(50 * 25);
    const vy = new Float32Array(50 * 25);
    const ecoA = new EcologySystem(makeSeaweedTerrain(), 50, 25);
    ecoA.setSeaweedTempMultiplier(1.0);
    const ecoB = new EcologySystem(makeSeaweedTerrain(), 50, 25);
    ecoB.setSeaweedTempMultiplier(0.3);
    for (let i = 0; i < 100; i++) {
      ecoA.update(1, 20, vx, vy);
      ecoB.update(1, 20, vx, vy);
    }
    expect(ecoA.getSeaweedDensity(41, 12)).toBeGreaterThan(ecoB.getSeaweedDensity(41, 12));
  });
});
