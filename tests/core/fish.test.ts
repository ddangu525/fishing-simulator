import { describe, it, expect } from 'vitest';
import { AgentSystem } from '../../src/core/fish';
import { SpatialHash } from '../../src/core/spatial-hash';
import { TerrainGrid } from '../../src/core/terrain';
import { SPECIES } from '../../src/data/fish-species';

describe('AgentSystem', () => {
  function makeSystem() {
    const terrain = new TerrainGrid(100, 50);
    const spatialHash = new SpatialHash(2);
    return new AgentSystem(terrain, spatialHash);
  }

  it('spawns agents for a given species', () => {
    const sys = makeSystem();
    const rockfish = SPECIES.find(s => s.id === 'rockfish')!;
    sys.spawnSpecies(rockfish, 5);
    expect(sys.getAgents().length).toBe(5);
  });

  it('agents move after update', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 3);
    const before = sys.getAgents().map(a => ({ ...a.position }));
    const zeroVx = new Float32Array(100 * 50);
    const zeroVy = new Float32Array(100 * 50);
    sys.update(1, 20, 6, zeroVx, zeroVy, null);
    const after = sys.getAgents();
    const moved = after.some((a, i) =>
      a.position.x !== before[i].x || a.position.y !== before[i].y
    );
    expect(moved).toBe(true);
  });

  it('agents stay within terrain bounds', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 10);
    const zeroV = new Float32Array(100 * 50);
    for (let i = 0; i < 100; i++) {
      sys.update(0.1, 20, 12, zeroV, zeroV, null);
    }
    for (const a of sys.getAgents()) {
      expect(a.position.x).toBeGreaterThanOrEqual(0);
      expect(a.position.x).toBeLessThan(100);
      expect(a.position.y).toBeGreaterThanOrEqual(0);
      expect(a.position.y).toBeLessThan(50);
    }
  });

  it('nocturnal agents are inactive during day', () => {
    const sys = makeSystem();
    const rockfish = SPECIES.find(s => s.id === 'rockfish')!;
    sys.spawnSpecies(rockfish, 3);
    const zeroV = new Float32Array(100 * 50);
    sys.update(1, 20, 14, zeroV, zeroV, null);
    const agents = sys.getAgents();
    expect(agents.every(a => !a.isActive)).toBe(true);
  });

  it('handles invertebrate species (slow movers)', () => {
    const sys = makeSystem();
    const urchin = SPECIES.find(s => s.id === 'sea_urchin')!;
    sys.spawnSpecies(urchin, 5);
    expect(sys.getAgents().length).toBe(5);
    const zeroV = new Float32Array(100 * 50);
    sys.update(1, 20, 12, zeroV, zeroV, null);
    expect(sys.getAgents().length).toBe(5);
  });

  it('removes agents that exit the simulation boundary', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 1);
    const agents = sys.getAgents();
    agents[0].position.x = -1;
    sys.cleanup();
    expect(sys.getAgents().length).toBe(0);
  });
});
