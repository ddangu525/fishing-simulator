import { FishAgent, GrowthStage } from './types';
import { SpatialHash } from './spatial-hash';
import { TerrainGrid } from './terrain';
import { SpeciesParams } from '../data/fish-species';
import {
  computeTempScale,
  computeTempDepthSteering,
  computeCurrentResponse,
  computePressureScale,
  computePressureDepthOffset,
  updateEnergy,
  computeEnergyScale,
} from './fish-environment';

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
    plankton: Float32Array | null,
    weatherClass: string = 'clear',
    seaweedDensityFn: ((x: number, y: number) => number) | null = null,
    planktonW = 250,
    planktonH = 125,
    pressureDelta = 0,
    getWaterTempFn: ((gridX: number, gridZ: number, depthM: number) => number) | null = null,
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
      let weatherSpeedMul = 1.0;
      let weatherDepthPush = 0;
      let fleeToReef = false; // seek shelter near terrain
      if (weatherClass === 'typhoon') {
        agent.isActive = false;
        weatherDepthPush = -8;
        fleeToReef = true;
      } else if (weatherClass === 'storm') {
        // All fish become less active, seek shelter
        agent.isActive = agent.isActive && species.foodType === 'carnivore' && species.speed >= 7;
        weatherSpeedMul = agent.isActive ? 0.6 : 0;
        weatherDepthPush = -5;
        fleeToReef = true;
      } else if (weatherClass === 'rainy') {
        if (species.foodType === 'carnivore') weatherSpeedMul = 1.5;
        else weatherSpeedMul = 0.8;
        weatherDepthPush = -2;
      } else if (weatherClass === 'cloudy') {
        weatherSpeedMul = 1.2;
      }

      // ── Environment modifiers ──────────────────────────────────────────
      const currentDepthM = -agent.position.z;
      let tempScale = 1.0;
      let isTempStress = false;
      const pressureScale = computePressureScale(pressureDelta);
      const pressureDepthOffset = computePressureDepthOffset(pressureDelta);

      if (getWaterTempFn) {
        const tix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const tiz = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const waterTemp = getWaterTempFn(tix, tiz, currentDepthM);
        tempScale = computeTempScale(waterTemp, species.tempMin, species.tempMax);
        isTempStress = tempScale < 1.0;

        const tempAbove = getWaterTempFn(tix, tiz, Math.max(species.depthMin, currentDepthM - 2));
        const tempBelow = getWaterTempFn(tix, tiz, Math.min(species.depthMax, currentDepthM + 2));
        const depthSteering = computeTempDepthSteering(waterTemp, tempAbove, tempBelow, species.tempMin, species.tempMax);
        // positive steering = rise (shallower = less negative z), negative = sink (deeper = more negative z)
        agent.position.z += depthSteering * dt;
      }

      // Pressure depth offset (gradual movement toward target)
      if (pressureDepthOffset !== 0) {
        const targetDepth = currentDepthM - pressureDepthOffset;
        const clampedDepth = Math.max(species.depthMin, Math.min(species.depthMax, targetDepth));
        agent.position.z += ((-clampedDepth) - agent.position.z) * 0.01;
      }

      // Energy-based deactivation
      const energyScale = computeEnergyScale(agent.energy);
      if (agent.energy < 0.2) {
        agent.isActive = false;
      }

      // Declare steering variables accessible in both active and energy update blocks
      let predatorChaseX = 0;
      let predatorChaseY = 0;
      let currentResp = { steerX: 0, steerY: 0, driftScale: 1.0, speedBonus: 1.0 };

      if (!agent.isActive) {
        // Inactive: slow drift + push deep + seek reef shelter
        agent.velocity.x *= 0.85;
        agent.velocity.y *= 0.85;
        if (weatherDepthPush < 0) {
          agent.position.z = Math.max(
            -species.depthMax,
            agent.position.z + weatherDepthPush * dt,
          );
        }
        // Flee toward reef/rocky areas during storms
        if (fleeToReef) {
          const ix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
          const iy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
          // Move toward higher x (closer to rock shore)
          if (this.terrain.getDepth(ix, iy) < -3) {
            agent.velocity.x += 2.0 * dt;
          }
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

        // --- Predator-prey interactions with OTHER species ---
        let preyFleeX = 0;
        let preyFleeY = 0;

        if (species.foodType === 'carnivore') {
          // Carnivores chase smaller/slower nearby fish
          for (const nid of neighborIds) {
            if (nid === agent.id) continue;
            const prey = agentById.get(nid);
            if (!prey || !prey.isActive) continue;
            const preySpecies = this.speciesMap.get(prey.id);
            if (!preySpecies || preySpecies.id === species.id) continue;
            // Only chase smaller/slower species
            if (preySpecies.speed >= species.speed) continue;
            const dx = prey.position.x - agent.position.x;
            const dy = prey.position.y - agent.position.y;
            const dist = Math.sqrt(dx * dx + dy * dy) + 1e-6;
            if (dist < species.sensingRadius * 2) {
              predatorChaseX += (dx / dist) * 3;
              predatorChaseY += (dy / dist) * 3;
              break; // chase one prey at a time
            }
          }
        } else {
          // Non-carnivores flee from nearby carnivores
          for (const nid of neighborIds) {
            if (nid === agent.id) continue;
            const predator = agentById.get(nid);
            if (!predator || !predator.isActive) continue;
            const predSpecies = this.speciesMap.get(predator.id);
            if (!predSpecies || predSpecies.foodType !== 'carnivore') continue;
            if (predSpecies.speed <= species.speed) continue; // can outrun
            const dx = predator.position.x - agent.position.x;
            const dy = predator.position.y - agent.position.y;
            const dist = Math.sqrt(dx * dx + dy * dy) + 1e-6;
            if (dist < species.sensingRadius * 1.5) {
              // Flee in opposite direction
              preyFleeX -= (dx / dist) * 5;
              preyFleeY -= (dy / dist) * 5;
            }
          }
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

        // Apply predator-prey steering
        steerX += predatorChaseX + preyFleeX;
        steerY += predatorChaseY + preyFleeY;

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

        // Food attraction: herbivores → seaweed, filter feeders → plankton
        if (seaweedDensityFn && (species.foodType === 'herbivore' || species.foodType === 'omnivore')) {
          // Sample 4 directions for seaweed density, steer toward highest
          const sampleD = species.sensingRadius * 2;
          let bestFoodX = 0, bestFoodY = 0, bestDensity = 0;
          for (const [fdx, fdy] of [[sampleD, 0], [-sampleD, 0], [0, sampleD], [0, -sampleD]]) {
            const sx = agent.position.x + fdx;
            const sy = agent.position.y + fdy;
            const d = seaweedDensityFn(sx, sy);
            if (d > bestDensity) { bestDensity = d; bestFoodX = fdx; bestFoodY = fdy; }
          }
          if (bestDensity > 0.1) {
            steerX += bestFoodX * 0.005;
            steerY += bestFoodY * 0.005;
          }
        }

        if (plankton && species.foodType === 'filter_feeder') {
          // Steer toward high plankton areas
          const px = Math.floor((agent.position.x / W) * planktonW);
          const py = Math.floor((agent.position.y / H) * planktonH);
          const sampleD = 3;
          let bestPX = 0, bestPY = 0, bestPVal = 0;
          for (const [fdx, fdy] of [[sampleD, 0], [-sampleD, 0], [0, sampleD], [0, -sampleD]]) {
            const sx = Math.max(0, Math.min(planktonW - 1, px + fdx));
            const sy = Math.max(0, Math.min(planktonH - 1, py + fdy));
            const pv = plankton[sy * planktonW + sx];
            if (pv > bestPVal) { bestPVal = pv; bestPX = fdx; bestPY = fdy; }
          }
          if (bestPVal > 0.05) {
            steerX += bestPX * 2;
            steerY += bestPY * 2;
          }
        }

        // Current influence — speed-based response
        const cix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const ciy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const cellIdx = ciy * W + cix;
        const cvx = vx[cellIdx];
        const cvy = vy[cellIdx];
        currentResp = computeCurrentResponse(cvx, cvy, species.speed, agent.velocity.x, agent.velocity.y);
        steerX += cvx * currentResp.driftScale + currentResp.steerX;
        steerY += cvy * currentResp.driftScale + currentResp.steerY;

        agent.velocity.x += steerX * dt;
        agent.velocity.y += steerY * dt;
      }

      // Clamp speed — species.speed * 5 cells/sec (speed 5 → 25 cells/sec ≈ 2.5m/sec)
      const combinedScale = Math.max(0.1, Math.min(3.0, tempScale * pressureScale * energyScale * currentResp.speedBonus));
      const maxSpeed = species.speed * 5 * combinedScale;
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

      // ── Energy update ──────────────────────────────────────────────────
      {
        const eix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const eiy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const eci = eiy * W + eix;
        const ecvx = vx[eci];
        const ecvy = vy[eci];
        const dot = agent.velocity.x * ecvx + agent.velocity.y * ecvy;
        const isAgainstCurrent = dot < -0.1;
        const isHunting = agent.isActive && species.foodType === 'carnivore' && (predatorChaseX !== 0 || predatorChaseY !== 0);
        const curSpd = Math.sqrt(agent.velocity.x ** 2 + agent.velocity.y ** 2);
        const isResting = !isTempStress && curSpd < 2;

        let isFeeding = false;
        if (seaweedDensityFn && (species.foodType === 'herbivore' || species.foodType === 'omnivore')) {
          if (seaweedDensityFn(agent.position.x, agent.position.y) > 0.1) isFeeding = true;
        }
        if (plankton && species.foodType === 'filter_feeder') {
          const epx = Math.floor((agent.position.x / W) * planktonW);
          const epy = Math.floor((agent.position.y / H) * planktonH);
          const epi = Math.max(0, Math.min(planktonW * planktonH - 1, epy * planktonW + epx));
          if (plankton[epi] > 0.05) isFeeding = true;
        }
        // Carnivore predation recovery: actively chasing prey = feeding
        if (species.foodType === 'carnivore' && isHunting) isFeeding = true;

        agent.energy = updateEnergy(agent.energy, dt, {
          isAgainstCurrent,
          isTempStress,
          isHunting,
          isFeeding,
          isResting,
        });
      }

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
