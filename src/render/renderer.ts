import { Camera } from './camera';
import { SkyRenderer } from './sky';
import { SeaSurfaceRenderer } from './sea-surface';
import { RockRenderer } from './rock';
import { FishermanRenderer } from './fisherman';
import { HUDRenderer } from './hud';
import { Simulation } from '../core/simulation';
import type { ViewMode } from '../core/types';

// TODO: import { UnderwaterRenderer } from './underwater'; — not yet implemented

export class Renderer {
  private camera: Camera;
  private sky: SkyRenderer;
  private sea: SeaSurfaceRenderer;
  private rock: RockRenderer;
  private fisherman: FishermanRenderer;
  private hud: HUDRenderer;

  constructor() {
    this.camera = new Camera();
    this.sky = new SkyRenderer();
    this.sea = new SeaSurfaceRenderer();
    this.rock = new RockRenderer();
    this.fisherman = new FishermanRenderer();
    this.hud = new HUDRenderer();
  }

  render(ctx: CanvasRenderingContext2D, sim: Simulation, viewMode: ViewMode, time: number): void {
    const regions = this.camera.getRegions();
    const simTime = sim.getTime();
    const weather = sim.getWeather();
    const tidal = sim.getTidalInfo();

    // 1. Sky
    this.sky.render(ctx, regions, simTime, weather);

    // 2. Sea surface
    this.sea.render(ctx, regions, time, weather, tidal.waterLevel);

    // 3. Omniscient underwater overlay
    // TODO: implement UnderwaterRenderer and enable when viewMode === 'omniscient'
    void viewMode;

    // 4. Rock
    this.rock.render(ctx, regions, tidal.waterLevel);

    // 5. Fisherman
    this.fisherman.render(ctx, regions, this.camera.getAngle());

    // 6. HUD
    this.hud.render(ctx, simTime, weather, tidal, sim.getSpeed(), viewMode, this.camera.getAngle());
  }

  getCamera(): Camera { return this.camera; }
}
