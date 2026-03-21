import { createGeojeTerrain } from '../data/geoje-terrain';
import { TidalSystem } from './tidal';
import { WeatherSystem } from './weather';
import { EcologySystem } from './ecology';
import { SpatialHash } from './spatial-hash';
import { AgentSystem } from './fish';
import { createSimTime } from './lunar';
import { getMobileSpecies } from '../data/fish-species';
import { TerrainGrid } from './terrain';
import {
  FishAgent,
  SimTime,
  SpeedMultiplier,
  TidalInfo,
  WeatherState,
  PLANKTON_GRID_WIDTH,
  PLANKTON_GRID_HEIGHT,
  GRID_WIDTH,
  GRID_HEIGHT,
} from './types';

export class Simulation {
  private currentTime: number;
  private speed: SpeedMultiplier;
  private paused: boolean;

  private terrain: TerrainGrid;
  private tidalSystem: TidalSystem;
  private weatherSystem: WeatherSystem;
  private ecologySystem: EcologySystem;
  private spatialHash: SpatialHash;
  private agentSystem: AgentSystem;

  // Zero velocity fields — OceanSystem (Web Worker) is NOT created here.
  // Ocean integration happens in main.ts.
  private velocityX: Float32Array;
  private velocityY: Float32Array;

  constructor(initialDate?: Date) {
    const startDate = initialDate ?? new Date();
    // Start at 06:00 on the given day
    this.currentTime = new Date(
      startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 6,
    ).getTime();
    this.speed = 1;
    this.paused = false;

    // Build terrain
    this.terrain = createGeojeTerrain();

    // Subsystems
    this.tidalSystem = new TidalSystem();
    this.weatherSystem = new WeatherSystem({
      pressure: 1015,
      temperature: 22,
      windSpeed: 3,
      surfaceTemp: 22,
      bottomTemp: 17,
    });
    this.ecologySystem = new EcologySystem(
      this.terrain,
      PLANKTON_GRID_WIDTH,
      PLANKTON_GRID_HEIGHT,
    );
    this.spatialHash = new SpatialHash(2);
    this.agentSystem = new AgentSystem(this.terrain, this.spatialHash);

    // Zero velocity fields (no OceanSystem in test/constructor environment)
    const fieldSize = GRID_WIDTH * GRID_HEIGHT;
    this.velocityX = new Float32Array(fieldSize);
    this.velocityY = new Float32Array(fieldSize);

    // Spawn initial fish populations for the current month
    this.spawnForMonth(startDate.getMonth() + 1);
  }

  /** Clear agents and respawn species active in the given month (1-12). */
  private spawnForMonth(month: number): void {
    this.spatialHash = new SpatialHash(2);
    this.agentSystem = new AgentSystem(this.terrain, this.spatialHash);
    const mobileSpecies = getMobileSpecies();
    const seasonalSpecies = mobileSpecies.filter((s) =>
      s.seasonMonths.includes(month),
    );
    for (const species of seasonalSpecies) {
      this.agentSystem.spawnSpecies(species, species.initialCount);
    }
  }

  /** Jump to a specific date, respawning agents for that month. */
  setDate(date: Date): void {
    this.currentTime = new Date(
      date.getFullYear(), date.getMonth(), date.getDate(),
      new Date(this.currentTime).getHours(),
      new Date(this.currentTime).getMinutes(),
    ).getTime();
    this.spawnForMonth(date.getMonth() + 1);
  }

  tick(dtMs: number): void {
    if (this.paused) return;

    this.currentTime += dtMs * this.speed;

    const simTime = createSimTime(this.currentTime);
    const dtSec = (dtMs * this.speed) / 1000;

    // Update weather
    this.weatherSystem.update(dtSec);

    // Tidal info (used for ecology/agents)
    const tSec = this.currentTime / 1000;
    const waterLevel = this.tidalSystem.getWaterLevel(tSec);
    const currentForce = this.tidalSystem.getCurrentForce(tSec);

    // Update ecology
    const weatherState = this.weatherSystem.getState();
    this.ecologySystem.update(
      dtSec,
      weatherState.surfaceTemp,
      this.velocityX,
      this.velocityY,
    );

    // Update agents
    this.agentSystem.update(
      dtSec,
      weatherState.surfaceTemp,
      simTime.hour,
      this.velocityX,
      this.velocityY,
      this.ecologySystem.getPlanktonGrid(),
    );

    // Suppress unused variable warnings
    void waterLevel;
    void currentForce;
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  getTime(): SimTime {
    return createSimTime(this.currentTime);
  }

  getWeather(): WeatherState {
    return this.weatherSystem.getState();
  }

  getTidalInfo(): TidalInfo {
    const tSec = this.currentTime / 1000;
    const simTime = createSimTime(this.currentTime);
    const waterLevel = this.tidalSystem.getWaterLevel(tSec);
    const direction = this.tidalSystem.getTideDirection(tSec);
    const currentForce = this.tidalSystem.getCurrentForce(tSec);
    const multtae = this.tidalSystem.getMulttae(simTime.lunarDay);
    const isSari = this.tidalSystem.isSari(multtae);
    const isJogeum = this.tidalSystem.isJogeum(multtae);

    return {
      waterLevel,
      multtae,
      isSari,
      isJogeum,
      direction,
      currentForce,
    };
  }

  getAgents(): FishAgent[] {
    return this.agentSystem.getAgents();
  }

  getVelocityField(): { vx: Float32Array; vy: Float32Array } {
    return { vx: this.velocityX, vy: this.velocityY };
  }

  getPlanktonGrid(): Float32Array {
    return this.ecologySystem.getPlanktonGrid();
  }

  getTerrain(): TerrainGrid {
    return this.terrain;
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  setSpeed(s: SpeedMultiplier): void {
    this.speed = s;
  }

  isPaused(): boolean {
    return this.paused;
  }

  getSpeed(): SpeedMultiplier {
    return this.speed;
  }
}
