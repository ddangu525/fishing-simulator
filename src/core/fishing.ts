import type { FishAgent, SimTime, WeatherState, TidalInfo } from './types';
import { WeatherClass } from './types';
import { getSpecies } from '../data/fish-species';

export type FishingState = 'idle' | 'casting' | 'waiting' | 'nibble' | 'hooked' | 'fighting' | 'landing' | 'caught' | 'escaped';

export interface CaughtFish {
  speciesId: string;
  nameKo: string;
  weight: number;
  length: number;
  timestamp: number;
  locationId: string;
}

// Realistic size ranges per species (cm, kg)
const FISH_SIZE: Record<string, { minCm: number; maxCm: number; minKg: number; maxKg: number }> = {
  black_bream: { minCm: 20, maxCm: 55, minKg: 0.3, maxKg: 3.5 },
  red_bream: { minCm: 25, maxCm: 70, minKg: 0.5, maxKg: 7.0 },
  rockfish: { minCm: 15, maxCm: 35, minKg: 0.1, maxKg: 1.2 },
  black_rockfish: { minCm: 20, maxCm: 50, minKg: 0.3, maxKg: 3.0 },
  sea_bass: { minCm: 30, maxCm: 90, minKg: 0.8, maxKg: 8.0 },
  girella: { minCm: 20, maxCm: 50, minKg: 0.3, maxKg: 3.0 },
  parrotfish: { minCm: 25, maxCm: 60, minKg: 0.5, maxKg: 5.0 },
  mullet: { minCm: 25, maxCm: 60, minKg: 0.3, maxKg: 3.0 },
  halfbeak: { minCm: 20, maxCm: 40, minKg: 0.05, maxKg: 0.3 },
  mackerel: { minCm: 25, maxCm: 45, minKg: 0.3, maxKg: 1.5 },
  horse_mackerel: { minCm: 20, maxCm: 40, minKg: 0.1, maxKg: 0.8 },
  greenling: { minCm: 20, maxCm: 40, minKg: 0.2, maxKg: 1.5 },
  surf_perch: { minCm: 15, maxCm: 30, minKg: 0.1, maxKg: 0.5 },
  puffer: { minCm: 20, maxCm: 50, minKg: 0.3, maxKg: 3.0 },
  flounder: { minCm: 30, maxCm: 80, minKg: 0.5, maxKg: 6.0 },
  spear_squid: { minCm: 20, maxCm: 40, minKg: 0.2, maxKg: 1.0 },
  octopus: { minCm: 30, maxCm: 80, minKg: 0.5, maxKg: 4.0 },
  blue_crab: { minCm: 10, maxCm: 25, minKg: 0.1, maxKg: 0.5 },
  sea_urchin: { minCm: 3, maxCm: 8, minKg: 0.05, maxKg: 0.15 },
  starfish: { minCm: 8, maxCm: 25, minKg: 0.05, maxKg: 0.3 },
  top_shell: { minCm: 5, maxCm: 12, minKg: 0.05, maxKg: 0.2 },
};

function gaussRandom(): number {
  // Box-Muller transform — mostly small, occasionally large
  const u1 = Math.random();
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function generateSize(speciesId: string): { length: number; weight: number } {
  const range = FISH_SIZE[speciesId] ?? { minCm: 10, maxCm: 30, minKg: 0.1, maxKg: 1.0 };
  // Skewed toward smaller: mean at 35% of range, sigma 20%
  const t = Math.max(0, Math.min(1, 0.35 + gaussRandom() * 0.2));
  const length = Math.round(range.minCm + (range.maxCm - range.minCm) * t);
  const weight = +(range.minKg + (range.maxKg - range.minKg) * (t * t)).toFixed(2); // weight scales with square
  return { length, weight };
}

export class FishingSystem {
  private state: FishingState = 'idle';
  private stateTimer = 0;
  private hookGridX = 0;
  private hookGridY = 0;
  private targetAgent: FishAgent | null = null;
  private tension = 0;
  private fightProgress = 0;
  private fightResistance = 0;
  private nibbleWindow = 0;
  private isReeling = false;
  private caughtFish: CaughtFish | null = null;
  private locationId = 'geoje';
  private castWorldX = 0;
  private castWorldZ = 0;

  // Callbacks for sound/visual integration
  onNibble: (() => void) | null = null;
  onHooked: (() => void) | null = null;
  onCatch: ((fish: CaughtFish) => void) | null = null;
  onEscape: (() => void) | null = null;
  onReel: (() => void) | null = null;

  setLocationId(id: string): void { this.locationId = id; }

  /** Start casting to a target position (world coords) */
  cast(worldX: number, worldZ: number, gridW: number, gridH: number): void {
    if (this.state !== 'idle') return;
    this.state = 'casting';
    this.stateTimer = 0;
    this.castWorldX = worldX;
    this.castWorldZ = worldZ;
    // Convert world -> grid
    this.hookGridX = Math.floor(((worldX + 50) / 100) * gridW);
    this.hookGridY = Math.floor(((worldZ + 25) / 50) * gridH);
    this.hookGridX = Math.max(0, Math.min(gridW - 1, this.hookGridX));
    this.hookGridY = Math.max(0, Math.min(gridH - 1, this.hookGridY));
    this.caughtFish = null;
  }

  /** Strike — must be called during nibble state */
  strike(): void {
    if (this.state === 'nibble' && this.targetAgent) {
      this.state = 'hooked';
      this.stateTimer = 0;
      this.tension = 0.5;
      this.fightProgress = 0;
      const species = getSpecies(this.targetAgent.speciesId);
      // Resistance scales with speed but capped so fast fish are challenging, not impossible
      // speed 1 → 0.06, speed 5 → 0.18, speed 9 → 0.30
      this.fightResistance = species ? 0.03 + species.speed * 0.03 : 0.15;
      if (this.onHooked) this.onHooked();
    }
  }

  /** Set reeling state (hold space during fighting) */
  setReeling(reeling: boolean): void {
    this.isReeling = reeling;
  }

  /** Cancel/reset to idle */
  cancel(): void {
    this.state = 'idle';
    this.stateTimer = 0;
    this.targetAgent = null;
    this.caughtFish = null;
  }

  /** Main update — call every frame */
  update(
    dt: number,
    agents: FishAgent[],
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
    gridW: number,
    gridH: number,
  ): void {
    this.stateTimer += dt;

    switch (this.state) {
      case 'casting':
        if (this.stateTimer >= 0.5) {
          this.state = 'waiting';
          this.stateTimer = 0;
        }
        break;

      case 'waiting':
        this.checkForBite(dt, agents, simTime, weather, tidal, gridW, gridH);
        break;

      case 'nibble':
        this.nibbleWindow -= dt;
        if (this.nibbleWindow <= 0) {
          // Missed the strike window
          this.state = 'waiting';
          this.stateTimer = 0;
          this.targetAgent = null;
        }
        break;

      case 'hooked':
        // Brief pause before fighting starts
        if (this.stateTimer >= 0.3) {
          this.state = 'fighting';
          this.stateTimer = 0;
        }
        break;

      case 'fighting':
        this.updateFighting(dt);
        break;

      case 'landing':
        if (this.stateTimer >= 1.0) {
          this.state = 'caught';
          this.stateTimer = 0;
          // Generate fish
          if (this.targetAgent) {
            const species = getSpecies(this.targetAgent.speciesId);
            const size = generateSize(this.targetAgent.speciesId);
            this.caughtFish = {
              speciesId: this.targetAgent.speciesId,
              nameKo: species?.nameKo ?? '\uC54C \uC218 \uC5C6\uB294 \uC5B4\uC885',
              weight: size.weight,
              length: size.length,
              timestamp: simTime.timestamp,
              locationId: this.locationId,
            };
            if (this.onCatch) this.onCatch(this.caughtFish);
          }
        }
        break;

      case 'caught':
        if (this.stateTimer >= 3.0) {
          this.state = 'idle';
          this.targetAgent = null;
        }
        break;

      case 'escaped':
        if (this.stateTimer >= 2.0) {
          this.state = 'idle';
          this.targetAgent = null;
        }
        break;
    }
  }

  private checkForBite(
    _dt: number,
    agents: FishAgent[],
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
    _gridW: number,
    _gridH: number,
  ): void {
    // Find active fish near the hook (within 50 grid cells ~ 5m)
    const hookR = 50;
    let nearbyCount = 0;
    let closestAgent: FishAgent | null = null;
    let closestDist = Infinity;

    for (const agent of agents) {
      if (!agent.isActive) continue;
      const dx = agent.position.x - this.hookGridX;
      const dy = agent.position.y - this.hookGridY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < hookR) {
        nearbyCount++;
        if (dist < closestDist) {
          closestDist = dist;
          closestAgent = agent;
        }
      }
    }

    if (nearbyCount === 0 || !closestAgent) return;

    // Base bite probability
    let biteChance = 0.015 * _dt; // ~1.5% per second base

    // Tidal bonus
    if (tidal.isSari) biteChance *= 1.5;
    if (tidal.multtae >= 1 && tidal.multtae <= 3) biteChance *= 1.3;

    // Time bonus (dawn/dusk)
    const hour = simTime.hour;
    if ((hour >= 5 && hour < 7) || (hour >= 17 && hour < 20)) biteChance *= 2.0;

    // Weather penalty
    if (weather.weatherClass === WeatherClass.Storm) biteChance *= 0.1;
    if (weather.weatherClass === WeatherClass.Typhoon) biteChance *= 0.02;

    // Proximity bonus
    if (closestDist < 20) biteChance *= 2.0;

    // Moon phase bonus
    const moonDist = Math.min(simTime.moonPhase, 1 - simTime.moonPhase);
    if (moonDist < 0.1) biteChance *= 1.3;

    // Energy modifier: exhausted fish don't bite, comfortable fish bite more
    if (closestAgent.energy < 0.2) biteChance *= 0.3;
    else if (closestAgent.energy < 0.5) biteChance *= 0.7;
    else if (closestAgent.energy >= 0.8) biteChance *= 1.5; // well-fed = actively feeding

    if (Math.random() < biteChance) {
      this.state = 'nibble';
      this.stateTimer = 0;
      this.targetAgent = closestAgent;
      this.nibbleWindow = 1.5 + Math.random() * 1.5; // 1.5-3 seconds to strike
      if (this.onNibble) this.onNibble();
    }
  }

  private fishPullTimer = 0;
  private fishIsPulling = false;

  private updateFighting(dt: number): void {
    // Fish pulls intermittently (돌진) — not constant
    this.fishPullTimer -= dt;
    if (this.fishPullTimer <= 0) {
      this.fishIsPulling = !this.fishIsPulling;
      // Pull for 0.5-1.5s, rest for 1-3s
      this.fishPullTimer = this.fishIsPulling
        ? 0.5 + Math.random() * 1.0
        : 1.0 + Math.random() * 2.0;
    }

    if (this.fishIsPulling) {
      // Fish is pulling — tension rises (but manageable if you stop reeling)
      this.tension += this.fightResistance * dt * 0.4;
    } else {
      // Fish resting — tension drops noticeably
      this.tension -= dt * 0.15;
    }

    // Fish stamina decreases over time (faster for fast fish = they tire quicker)
    const staminaDecay = 0.01 + this.fightResistance * 0.03;
    this.fightResistance = Math.max(0.02, this.fightResistance - dt * staminaDecay);

    if (this.isReeling) {
      // Reeling: increases both tension and progress
      this.tension += dt * 0.12;
      this.fightProgress += dt * 0.1;
      if (Math.random() < dt * 5 && this.onReel) this.onReel();
    } else {
      // Not reeling: tension drops faster, progress slowly drops
      this.tension -= dt * 0.18;
      this.fightProgress -= dt * 0.02;
    }

    // Clamp
    this.tension = Math.max(0, Math.min(1, this.tension));
    this.fightProgress = Math.max(0, Math.min(1, this.fightProgress));

    // Line break: too much tension
    if (this.tension > 0.95) {
      this.state = 'escaped';
      this.stateTimer = 0;
      if (this.onEscape) this.onEscape();
      return;
    }

    // Fish escapes: too little tension for too long
    if (this.tension < 0.05 && this.stateTimer > 3) {
      this.state = 'escaped';
      this.stateTimer = 0;
      if (this.onEscape) this.onEscape();
      return;
    }

    // Landing: progress complete
    if (this.fightProgress >= 1.0) {
      this.state = 'landing';
      this.stateTimer = 0;
    }
  }

  // --- Public getters ---
  getState(): FishingState { return this.state; }
  getTension(): number { return this.tension; }
  getFightProgress(): number { return this.fightProgress; }
  getCaughtFish(): CaughtFish | null { return this.caughtFish; }
  getStateTimer(): number { return this.stateTimer; }
  getHookWorldPos(): { x: number; z: number } { return { x: this.castWorldX, z: this.castWorldZ }; }
  getTargetAgent(): FishAgent | null { return this.targetAgent; }
  isFishPulling(): boolean { return this.fishIsPulling; }
}
