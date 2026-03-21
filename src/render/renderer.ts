import { Camera } from './camera';
import { SkyRenderer } from './sky';
import { SeaSurfaceRenderer } from './sea-surface';
import { RockRenderer } from './rock';
import { FishermanRenderer } from './fisherman';
import { UnderwaterRenderer } from './underwater';
import { CrossSectionRenderer } from './cross-section';
import { HUDRenderer } from './hud';
import { Simulation } from '../core/simulation';
import type { ViewMode } from '../core/types';

export class Renderer {
  private camera: Camera;
  private sky: SkyRenderer;
  private sea: SeaSurfaceRenderer;
  private rock: RockRenderer;
  private fisherman: FishermanRenderer;
  private underwater: UnderwaterRenderer;
  private crossSection: CrossSectionRenderer;
  private hud: HUDRenderer;

  constructor() {
    this.camera = new Camera();
    this.sky = new SkyRenderer();
    this.sea = new SeaSurfaceRenderer();
    this.rock = new RockRenderer();
    this.fisherman = new FishermanRenderer();
    this.underwater = new UnderwaterRenderer();
    this.crossSection = new CrossSectionRenderer();
    this.hud = new HUDRenderer();
  }

  render(ctx: CanvasRenderingContext2D, sim: Simulation, viewMode: ViewMode, time: number): void {
    const simTime = sim.getTime();
    const weather = sim.getWeather();
    const tidal = sim.getTidalInfo();

    if (viewMode === 'cross-section') {
      // Cross-section draws its own sky + water + terrain + agents
      this.crossSection.render(ctx, {
        terrain: sim.getTerrain(),
        agents: sim.getAgents(),
        surfaceTemp: weather.surfaceTemp,
        bottomTemp: weather.bottomTemp,
      }, time);
    } else {
      const regions = this.camera.getRegions();

      // 1. Sky
      this.sky.render(ctx, regions, simTime, weather);

      // 2. Sea surface
      this.sea.render(ctx, regions, time, weather, tidal.waterLevel);

      // 3. Omniscient underwater overlay
      if (viewMode === 'omniscient') {
        this.underwater.render(ctx, regions, this.camera, {
          terrain: sim.getTerrain(),
          velocityX: sim.getVelocityField().vx,
          velocityY: sim.getVelocityField().vy,
          plankton: sim.getPlanktonGrid(),
          agents: sim.getAgents(),
          surfaceTemp: weather.surfaceTemp,
          bottomTemp: weather.bottomTemp,
        });
      }

      // 4. Rock
      this.rock.render(ctx, regions, tidal.waterLevel);

      // 5. Fisherman
      this.fisherman.render(ctx, regions, this.camera.getAngle());
    }

    // 6. HUD (always)
    this.hud.render(ctx, simTime, weather, tidal, sim.getSpeed(), viewMode, this.camera.getAngle(), this.camera.getYaw());
  }

  getCamera(): Camera { return this.camera; }
}
