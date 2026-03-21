import { FishAgent, GrowthStage } from './types';
import { SpatialHash } from './spatial-hash';
import { TerrainGrid } from './terrain';
import { SpeciesParams } from '../data/fish-species';

let nextId = 0;

export class AgentSystem {
  private agents: FishAgent[];
  private speciesMap: Map<number, SpeciesParams>;
  private terrain: TerrainGrid;
  private spatialHash: SpatialHash;

  constructor(terrain: TerrainGrid, spatialHash: SpatialHash) {
    this.terrain = terrain;
    this.spatialHash = spatialHash;
    this.agents = [];
    this.speciesMap = new Map();
  }

  spawnSpecies(species: SpeciesParams, count: number): void {
    for (let i = 0; i < count; i++) {
      const x = Math.random() * this.terrain.width * 0.7;
      const depthRange = species.depthMax - species.depthMin;
      const depth = species.depthMin + Math.random() * depthRange;
      // Map depth to y: deeper = higher y (towards bottom of grid)
      const yFraction = Math.min(depth / 25, 1);
      const y = yFraction * (this.terrain.height - 1);

      const id = nextId++;
      const agent: FishAgent = {
        id,
        speciesId: species.id,
        position: { x, y, z: -depth },
        velocity: {
          x: (Math.random() - 0.5) * species.speed * 0.2,
          y: (Math.random() - 0.5) * species.speed * 0.2,
        },
        growthStage: GrowthStage.Adult,
        energy: 1.0,
        isActive: true,
      };

      this.agents.push(agent);
      this.speciesMap.set(id, species);
    }
  }

  getAgents(): FishAgent[] {
    return this.agents;
  }

  update(
    dt: number,
    _waterTemp: number,
    hour: number,
    vx: Float32Array,
    vy: Float32Array,
    _plankton: unknown,
    weatherClass: string = 'clear',
  ): void {
    // Rebuild spatial hash
    this.spatialHash.clear();
    for (const agent of this.agents) {
      this.spatialHash.insert(agent.id, agent.position.x, agent.position.y);
    }

    // Build index map for fast agent lookup by id
    const agentById = new Map<number, FishAgent>();
    for (const agent of this.agents) {
      agentById.set(agent.id, agent);
    }

    const W = this.terrain.width;
    const H = this.terrain.height;

    for (const agent of this.agents) {
      const species = this.speciesMap.get(agent.id)!;

      // Day/night activity
      const isNight = hour < 6 || hour >= 20;
      // Nocturnal species active at night, diurnal species active during day
      agent.isActive = species.nocturnal ? isNight : !isNight;

      // Weather behavior modifiers
      // Storm/Typhoon: fish dive deep and hide — mostly inactive
      // Rainy: carnivores more active (murky water advantage)
      // Cloudy: all fish slightly more active (less light = less cautious)
      let weatherSpeedMul = 1.0;
      let weatherDepthPush = 0; // negative = push deeper
      if (weatherClass === 'typhoon') {
        agent.isActive = false; // all fish hide during typhoon
        weatherDepthPush = -5;
      } else if (weatherClass === 'storm') {
        // Most fish hide, but some large predators stay active
        if (species.speed < 7) agent.isActive = false;
        weatherSpeedMul = 0.5;
        weatherDepthPush = -3;
      } else if (weatherClass === 'rainy') {
        // Carnivores get a boost (murky water = hunting advantage)
        if (species.foodType === 'carnivore') weatherSpeedMul = 1.4;
        weatherDepthPush = -1;
      } else if (weatherClass === 'cloudy') {
        // All fish slightly more active
        weatherSpeedMul = 1.2;
      }

      if (!agent.isActive) {
        // Inactive: slow drift, push deeper
        agent.velocity.x *= 0.92;
        agent.velocity.y *= 0.92;
        // Push toward deeper water during storms
        if (weatherDepthPush < 0) {
          agent.position.z = Math.max(
            -species.depthMax,
            agent.position.z + weatherDepthPush * dt * 0.5,
          );
        }
      } else {
        // Active: Boids behavior + wander + current

        // Get same-species neighbors
        const neighborIds = this.spatialHash.query(
          agent.position.x,
          agent.position.y,
          species.sensingRadius,
        );

        let cohesionX = 0;
        let cohesionY = 0;
        let separationX = 0;
        let separationY = 0;
        let neighborCount = 0;

        for (const nid of neighborIds) {
          if (nid === agent.id) continue;
          const neighbor = agentById.get(nid);
          if (!neighbor || neighbor.speciesId !== agent.speciesId) continue;

          const dx = neighbor.position.x - agent.position.x;
          const dy = neighbor.position.y - agent.position.y;
          const dist = Math.sqrt(dx * dx + dy * dy) + 1e-6;

          cohesionX += neighbor.position.x;
          cohesionY += neighbor.position.y;

          // Separation: push away if too close
          const sepRadius = species.sensingRadius * 0.3;
          if (dist < sepRadius) {
            separationX -= dx / dist;
            separationY -= dy / dist;
          }

          neighborCount++;
        }

        let steerX = 0;
        let steerY = 0;

        if (neighborCount > 0) {
          // Cohesion: steer toward average position
          const avgX = cohesionX / neighborCount;
          const avgY = cohesionY / neighborCount;
          steerX += (avgX - agent.position.x) * 0.05;
          steerY += (avgY - agent.position.y) * 0.05;

          // Separation
          steerX += separationX * 0.1;
          steerY += separationY * 0.1;
        }

        // Random wander — grid is 1000 cells = 100m, so cells/sec needs to be significant
        // speed 5 → wander ±25 cells/sec² (after * dt = ±2.5 cells/sec velocity change)
        // Weather multiplier: cloudy=1.2x, rainy carnivore=1.4x, storm=0.5x
        steerX += (Math.random() - 0.5) * species.speed * 10 * weatherSpeedMul;
        steerY += (Math.random() - 0.5) * species.speed * 8 * weatherSpeedMul;

        // Terrain attraction: steer toward preferred terrain (reefs/rocky areas)
        // Sample terrain at 4 cardinal directions and steer toward shallower spots
        if (species.preferredTerrain.includes('reef') || species.preferredTerrain.includes('rocky') || species.preferredTerrain.includes('crevice')) {
          const sampleDist = species.sensingRadius * 3;
          let bestDx = 0, bestDy = 0;
          let shallowest = -999;
          for (const [sdx, sdy] of [[sampleDist, 0], [-sampleDist, 0], [0, sampleDist], [0, -sampleDist]]) {
            const sx = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x + sdx)));
            const sy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y + sdy)));
            const d = this.terrain.getDepth(sx, sy);
            if (d > shallowest && d < 0) { // shallow underwater = reef
              shallowest = d;
              bestDx = sdx; bestDy = sdy;
            }
          }
          if (shallowest > -10) { // reef nearby (shallower than 10m)
            steerX += bestDx * 0.003;
            steerY += bestDy * 0.003;
          }
        }

        // Current influence from velocity field
        const ix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const iy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const cellIdx = iy * W + ix;
        steerX += vx[cellIdx] * 0.5;
        steerY += vy[cellIdx] * 0.5;

        agent.velocity.x += steerX * dt;
        agent.velocity.y += steerY * dt;
      }

      // Clamp speed — species.speed * 5 cells/sec (speed 5 → 25 cells/sec ≈ 2.5m/sec)
      const maxSpeed = species.speed * 5;
      const curSpeed = Math.sqrt(
        agent.velocity.x * agent.velocity.x + agent.velocity.y * agent.velocity.y,
      );
      if (curSpeed > maxSpeed) {
        const scale = maxSpeed / curSpeed;
        agent.velocity.x *= scale;
        agent.velocity.y *= scale;
      }

      // Integrate position
      agent.position.x += agent.velocity.x * dt;
      agent.position.y += agent.velocity.y * dt;

      // Depth variation: gentle vertical wander within species range
      const depthWander = (Math.random() - 0.5) * species.speed * 0.1 * dt;
      agent.position.z += depthWander;
      agent.position.z = Math.max(-species.depthMax, Math.min(-species.depthMin, agent.position.z));

      // Terrain depth check: push fish away from land (depth >= 0)
      {
        const ix2 = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const iy2 = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const terrainDepth = this.terrain.getDepth(ix2, iy2);
        if (terrainDepth >= 0) {
          // On land — find direction toward deeper water and push back
          let pushX = 0;
          let pushY = 0;
          const sampleDist = 3;
          for (const [sdx, sdy] of [[sampleDist, 0], [-sampleDist, 0], [0, sampleDist], [0, -sampleDist]]) {
            const sx = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x + sdx)));
            const sy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y + sdy)));
            const d = this.terrain.getDepth(sx, sy);
            if (d < 0) { // underwater
              pushX += sdx;
              pushY += sdy;
            }
          }
          const pushLen = Math.sqrt(pushX * pushX + pushY * pushY) + 1e-6;
          agent.position.x += (pushX / pushLen) * 2;
          agent.position.y += (pushY / pushLen) * 2;
          agent.velocity.x = (pushX / pushLen) * species.speed * 0.5;
          agent.velocity.y = (pushY / pushLen) * species.speed * 0.5;
        }
      }

      // Boundary bounce (clamp and reflect)
      if (agent.position.x < 0) {
        agent.position.x = 0;
        agent.velocity.x = Math.abs(agent.velocity.x);
      } else if (agent.position.x >= W) {
        agent.position.x = W - 1e-4;
        agent.velocity.x = -Math.abs(agent.velocity.x);
      }

      if (agent.position.y < 0) {
        agent.position.y = 0;
        agent.velocity.y = Math.abs(agent.velocity.y);
      } else if (agent.position.y >= H) {
        agent.position.y = H - 1e-4;
        agent.velocity.y = -Math.abs(agent.velocity.y);
      }
    }
  }

  cleanup(): void {
    const W = this.terrain.width;
    const H = this.terrain.height;
    this.agents = this.agents.filter(
      a =>
        a.position.x >= 0 &&
        a.position.x < W &&
        a.position.y >= 0 &&
        a.position.y < H,
    );
  }
}
