import { HarmonicTidalSystem, type TidalProvider } from './tidal';
import { WeatherSystem } from './weather';
import { EcologySystem } from './ecology';
import { SpatialHash } from './spatial-hash';
import { AgentSystem } from './fish';
import { createSimTime } from './lunar';
import { getMobileSpecies } from '../data/fish-species';
import { TerrainGrid } from './terrain';
import { getLocation, DEFAULT_LOCATION_ID, type FishingLocation } from '../data/locations';
import {
  FishAgent,
  SimTime,
  SpeedMultiplier,
  TidalInfo,
  WeatherState,
  WeatherClass,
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
  private tidalSystem: TidalProvider;
  private weatherSystem: WeatherSystem;
  private ecologySystem: EcologySystem;
  private spatialHash: SpatialHash;
  private agentSystem: AgentSystem;

  // Zero velocity fields — OceanSystem (Web Worker) is NOT created here.
  // Ocean integration happens in main.ts.
  private velocityX: Float32Array;
  private velocityY: Float32Array;

  private location: FishingLocation;

  constructor(initialDate?: Date, locationId?: string, tidalProvider?: TidalProvider) {
    const startDate = initialDate ?? new Date();
    this.currentTime = startDate.getTime();
    this.speed = 1;
    this.paused = false;

    // Build terrain from location
    const locId = locationId ?? DEFAULT_LOCATION_ID;
    this.location = getLocation(locId)!;
    this.terrain = this.location.createTerrain();

    // Subsystems
    this.tidalSystem = tidalProvider ?? new HarmonicTidalSystem(locId);
    this.weatherSystem = new WeatherSystem({
      pressure: 1015,
      temperature: this.location.surfaceTemp,
      windSpeed: 3,
      surfaceTemp: this.location.surfaceTemp,
      bottomTemp: this.location.bottomTemp,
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

  /** Jump to a specific date/time, respawning agents for that month. */
  setDate(date: Date): void {
    this.currentTime = date.getTime();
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

    // Update agents (pass weather, ecology data for realistic behavior)
    this.agentSystem.update(
      dtSec,
      weatherState.surfaceTemp,
      simTime.hour,
      this.velocityX,
      this.velocityY,
      this.ecologySystem.getPlanktonGrid(),
      weatherState.weatherClass,
      (x: number, y: number) => this.ecologySystem.getSeaweedDensity(x, y),
      PLANKTON_GRID_WIDTH,
      PLANKTON_GRID_HEIGHT,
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

  forceWeather(wc: WeatherClass): void {
    this.weatherSystem.forceWeather(wc);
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

  getSeaweedDensity(x: number, y: number): number {
    return this.ecologySystem.getSeaweedDensity(x, y);
  }

  getEcology(): EcologySystem {
    return this.ecologySystem;
  }

  getTerrain(): TerrainGrid {
    return this.terrain;
  }

  getLocation(): FishingLocation {
    return this.location;
  }

  /** Switch to a different fishing location. Rebuilds terrain and respawns fish. */
  setLocation(locationId: string, tidalProvider?: TidalProvider): void {
    const loc = getLocation(locationId);
    if (!loc) return;
    this.location = loc;
    this.terrain = loc.createTerrain();
    this.tidalSystem = tidalProvider ?? new HarmonicTidalSystem(locationId);
    this.ecologySystem = new EcologySystem(
      this.terrain,
      PLANKTON_GRID_WIDTH,
      PLANKTON_GRID_HEIGHT,
    );
    this.weatherSystem = new WeatherSystem({
      pressure: 1015,
      temperature: loc.surfaceTemp,
      windSpeed: 3,
      surfaceTemp: loc.surfaceTemp,
      bottomTemp: loc.bottomTemp,
    });
    const d = new Date(this.currentTime);
    this.spawnForMonth(d.getMonth() + 1);
  }

  /** Replace the tidal provider at runtime (e.g., after KHOA data loads). */
  setTidalProvider(provider: TidalProvider): void {
    this.tidalSystem = provider;
  }

  /** Override water temperature with real data (e.g., KHOA). */
  setWaterTemp(surfaceTemp: number): void {
    this.weatherSystem.setWaterTemp(surfaceTemp);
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
