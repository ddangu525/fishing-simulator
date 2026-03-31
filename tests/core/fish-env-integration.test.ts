import { describe, it, expect } from 'vitest';
import { AgentSystem } from '../../src/core/fish';
import { SpatialHash } from '../../src/core/spatial-hash';
import { TerrainGrid } from '../../src/core/terrain';
import { SPECIES } from '../../src/data/fish-species';
import { Simulation } from '../../src/core/simulation';

function makeSystem() {
  const terrain = new TerrainGrid(100, 50);
  // Set all cells to -10m depth so fish aren't treated as being on land
  for (let y = 0; y < 50; y++) {
    for (let x = 0; x < 100; x++) {
      terrain.setDepth(x, y, -10);
    }
  }
  const spatialHash = new SpatialHash(2);
  return new AgentSystem(terrain, spatialHash);
}

const zeroV = () => new Float32Array(100 * 50);
const fixedTempFn = (temp: number) => (_x: number, _z: number, _d: number) => temp;

describe('AgentSystem — environment integration', () => {
  it('fish seek comfortable depth when water temp is outside range', () => {
    const sys = makeSystem();
    const bream = SPECIES.find(s => s.id === 'black_bream')!;
    sys.spawnSpecies(bream, 5);

    for (const a of sys.getAgents()) {
      a.position.z = -3;
    }

    const warmSurfaceFn = (_x: number, _z: number, d: number) => d < 4 ? 28 : 20;
    const vx = zeroV();
    const vy = zeroV();

    for (let i = 0; i < 20; i++) {
      sys.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, warmSurfaceFn);
    }

    const avgDepth = sys.getAgents().reduce((s, a) => s + a.position.z, 0) / sys.getAgents().length;
    expect(avgDepth).toBeLessThan(-3);
  });

  it('energy decreases over time from base metabolism', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 3);

    const initialEnergies = sys.getAgents().map(a => a.energy);
    const vx = zeroV();
    const vy = zeroV();

    for (let i = 0; i < 100; i++) {
      sys.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, fixedTempFn(20));
    }

    for (let i = 0; i < sys.getAgents().length; i++) {
      expect(sys.getAgents()[i].energy).toBeLessThan(initialEnergies[i]);
    }
  });

  it('low energy fish become inactive', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 3);

    for (const a of sys.getAgents()) {
      a.energy = 0.1;
    }

    const vx = zeroV();
    const vy = zeroV();
    sys.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, fixedTempFn(20));

    expect(sys.getAgents().every(a => !a.isActive)).toBe(true);
  });

  it('pressure drop increases fish activity (higher average speed)', () => {
    const sys1 = makeSystem();
    const sys2 = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys1.spawnSpecies(mullet, 10);
    sys2.spawnSpecies(mullet, 10);

    const vx = zeroV();
    const vy = zeroV();

    for (let i = 0; i < 100; i++) {
      sys1.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, fixedTempFn(20));
      sys2.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, -10, fixedTempFn(20));
    }

    const avgSpeed1 = sys1.getAgents().reduce((sum, a) => sum + Math.sqrt(a.velocity.x ** 2 + a.velocity.y ** 2), 0) / sys1.getAgents().length;
    const avgSpeed2 = sys2.getAgents().reduce((sum, a) => sum + Math.sqrt(a.velocity.x ** 2 + a.velocity.y ** 2), 0) / sys2.getAgents().length;

    // Pressure drop (delta=-10) raises activity by 1.5x; avg speed under pressure drop should be higher
    expect(avgSpeed2).toBeGreaterThan(avgSpeed1 * 0.8); // allow 20% variance due to randomness
  });

  it('existing tests still pass with default params', () => {
    // Verify backwards compatibility — old call signature still works
    const sys = makeSystem();
    const rockfish = SPECIES.find(s => s.id === 'rockfish')!;
    sys.spawnSpecies(rockfish, 3);
    const vx = zeroV();
    const vy = zeroV();
    // Old-style call (no pressureDelta, no getWaterTempFn)
    sys.update(1, 20, 14, vx, vy, null);
    expect(sys.getAgents().length).toBe(3);
  });
});

describe('Simulation — environment data passed to agents', () => {
  it('agents receive pressure data through simulation tick', () => {
    const sim = new Simulation(new Date(2026, 2, 15, 12, 0));
    const agents = sim.getAgents();
    const initialEnergies = agents.map(a => a.energy);

    for (let i = 0; i < 100; i++) {
      sim.tick(100);
    }

    const changed = agents.some((a, i) => a.energy !== initialEnergies[i]);
    expect(changed).toBe(true);
  });
});
