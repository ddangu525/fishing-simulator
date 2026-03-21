import { CANVAS_WIDTH, CANVAS_HEIGHT, FishAgent, GRID_WIDTH } from '../core/types';
import { TerrainGrid } from '../core/terrain';
import { getSpecies } from '../data/fish-species';
import { SPECIES_COLOR, SPECIES_SIZE, hexToRgba } from './underwater';

// ── Layout constants ─────────────────────────────────────────────────────────

const SURFACE_Y = 55;               // water surface line (px from top)
const BOTTOM_Y = 420;               // depth chart bottom edge
const LEFT_X = 45;                   // left margin for depth labels
const RIGHT_X = CANVAS_WIDTH - 5;   // right edge
const WORLD_W = 100;                 // meters (east–west)
const MAX_DEPTH = 25;                // meters

// ── Public interface ─────────────────────────────────────────────────────────

export interface CrossSectionData {
  terrain: TerrainGrid;
  agents: FishAgent[];
  surfaceTemp: number;
  bottomTemp: number;
}

// ── Renderer ─────────────────────────────────────────────────────────────────

export class CrossSectionRenderer {
  /** Cached terrain profile: shallowest depth per grid-x column. */
  private profileCache: number[] | null = null;

  render(
    ctx: CanvasRenderingContext2D,
    data: CrossSectionData,
    time: number,
  ): void {
    if (!this.profileCache) {
      this.profileCache = this._computeProfile(data.terrain);
    }

    this._drawSky(ctx);
    this._drawWater(ctx);
    this._drawDepthGrid(ctx);
    this._drawTempLabels(ctx, data.surfaceTemp, data.bottomTemp);
    this._drawTerrain(ctx);
    this._drawSeaweed(ctx, time);
    this._drawAgents(ctx, data.agents);
    this._drawFeatureLabels(ctx);
    this._drawWaterSurface(ctx, time);
    this._drawLegend(ctx);
  }

  // ── Coordinate helpers ──────────────────────────────────────────────────────

  private _depthToY(depthM: number): number {
    return SURFACE_Y + (depthM / MAX_DEPTH) * (BOTTOM_Y - SURFACE_Y);
  }

  private _worldXToScreenX(wx: number): number {
    return LEFT_X + (wx / WORLD_W) * (RIGHT_X - LEFT_X);
  }

  // ── Profile computation (cached once) ───────────────────────────────────────

  /**
   * For each grid-x column, find the shallowest (highest) depth value across
   * all y-rows.  This creates a composite profile that reveals reefs, ledges,
   * and the rock face regardless of their north-south position.
   */
  private _computeProfile(terrain: TerrainGrid): number[] {
    const profile = new Array<number>(terrain.width);
    for (let gx = 0; gx < terrain.width; gx++) {
      let shallowest = -Infinity;
      for (let gy = 0; gy < terrain.height; gy++) {
        const d = terrain.getDepth(gx, gy);
        if (d > shallowest) shallowest = d;
      }
      profile[gx] = shallowest;
    }
    return profile;
  }

  // ── Drawing layers ──────────────────────────────────────────────────────────

  private _drawSky(ctx: CanvasRenderingContext2D): void {
    const grad = ctx.createLinearGradient(0, 0, 0, SURFACE_Y);
    grad.addColorStop(0, '#0a1628');
    grad.addColorStop(1, '#1a3a5e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, SURFACE_Y);
  }

  private _drawWater(ctx: CanvasRenderingContext2D): void {
    const grad = ctx.createLinearGradient(0, SURFACE_Y, 0, CANVAS_HEIGHT);
    grad.addColorStop(0, '#1a5080');
    grad.addColorStop(0.4, '#103858');
    grad.addColorStop(1, '#081828');
    ctx.fillStyle = grad;
    ctx.fillRect(0, SURFACE_Y, CANVAS_WIDTH, CANVAS_HEIGHT - SURFACE_Y);
  }

  private _drawDepthGrid(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = '9px monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';

    for (const d of [2, 5, 10, 15, 20]) {
      const y = this._depthToY(d);

      ctx.strokeStyle = 'rgba(100,180,255,0.12)';
      ctx.lineWidth = 0.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(LEFT_X, y);
      ctx.lineTo(RIGHT_X, y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(100,180,255,0.55)';
      ctx.fillText(`${d}m`, LEFT_X - 4, y);
    }
    ctx.restore();
  }

  private _drawTempLabels(
    ctx: CanvasRenderingContext2D,
    surfaceTemp: number,
    bottomTemp: number,
  ): void {
    ctx.save();
    ctx.font = '8px monospace';
    ctx.textAlign = 'left';

    // Surface
    ctx.fillStyle = '#ff9960';
    ctx.textBaseline = 'top';
    ctx.fillText(`${surfaceTemp.toFixed(1)}°C`, 2, SURFACE_Y + 4);

    // Bottom
    ctx.fillStyle = '#6090c0';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${bottomTemp.toFixed(1)}°C`, 2, this._depthToY(MAX_DEPTH) - 2);

    ctx.restore();
  }

  private _drawTerrain(ctx: CanvasRenderingContext2D): void {
    const profile = this.profileCache;
    if (!profile) return;

    ctx.save();

    // Build terrain polygon path
    ctx.beginPath();

    const step = 2;
    for (let gx = 0; gx < profile.length; gx += step) {
      const worldX = (gx / profile.length) * WORLD_W;
      const screenX = this._worldXToScreenX(worldX);
      const depth = profile[gx];

      let screenY: number;
      if (depth > 0) {
        // Rock above water — progressive rise
        const rockFrac = Math.min(1, (worldX - 70) / 25);
        screenY = SURFACE_Y - Math.pow(Math.max(0, rockFrac), 0.6) * 45;
      } else {
        screenY = this._depthToY(Math.abs(depth));
      }

      if (gx === 0) ctx.moveTo(screenX, screenY);
      else ctx.lineTo(screenX, screenY);
    }

    // Close polygon along edges
    ctx.lineTo(RIGHT_X, 0);
    ctx.lineTo(RIGHT_X, CANVAS_HEIGHT);
    ctx.lineTo(LEFT_X, CANVAS_HEIGHT);
    ctx.closePath();

    // Dark terrain fill
    const grad = ctx.createLinearGradient(0, SURFACE_Y, 0, BOTTOM_Y);
    grad.addColorStop(0, '#1a2a1a');
    grad.addColorStop(1, '#0a1208');
    ctx.fillStyle = grad;
    ctx.fill();

    // Surface outline
    ctx.beginPath();
    for (let gx = 0; gx < profile.length; gx += step) {
      const worldX = (gx / profile.length) * WORLD_W;
      const screenX = this._worldXToScreenX(worldX);
      const depth = profile[gx];

      let screenY: number;
      if (depth > 0) {
        const rockFrac = Math.min(1, (worldX - 70) / 25);
        screenY = SURFACE_Y - Math.pow(Math.max(0, rockFrac), 0.6) * 45;
      } else {
        screenY = this._depthToY(Math.abs(depth));
      }

      if (gx === 0) ctx.moveTo(screenX, screenY);
      else ctx.lineTo(screenX, screenY);
    }
    ctx.strokeStyle = 'rgba(100,140,80,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }

  private _drawSeaweed(ctx: CanvasRenderingContext2D, time: number): void {
    const profile = this.profileCache;
    if (!profile) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(0,200,80,0.5)';
    ctx.lineWidth = 1;

    const step = 15;
    for (let gx = 10; gx < 700; gx += step) {
      const depth = profile[gx];
      if (depth > 0 || Math.abs(depth) > 15) continue;

      const worldX = (gx / 1000) * WORLD_W;
      const screenX = this._worldXToScreenX(worldX);
      const surfY = this._depthToY(Math.abs(depth));

      const bladeCount = 2 + Math.floor(Math.abs(Math.sin(gx * 0.7)) * 2);
      for (let b = 0; b < bladeCount; b++) {
        const len = 5 + Math.sin(gx * 0.3 + b * 1.7) * 3;
        const sway = Math.sin(time * 0.001 + gx * 0.5 + b) * 2;

        ctx.beginPath();
        ctx.moveTo(screenX + b * 3 - 3, surfY);
        ctx.quadraticCurveTo(
          screenX + b * 3 - 3 + sway,
          surfY - len / 2,
          screenX + b * 3 - 3 + sway * 1.5,
          surfY - len,
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private _drawAgents(ctx: CanvasRenderingContext2D, agents: FishAgent[]): void {
    ctx.save();
    ctx.font = '7px monospace';
    ctx.textBaseline = 'middle';

    const visible: Array<{
      screenX: number;
      screenY: number;
      depthM: number;
      speciesId: string;
      nameKo: string;
    }> = [];

    for (const agent of agents) {
      if (!agent.isActive) continue;
      const species = getSpecies(agent.speciesId);
      if (!species || !species.mobile) continue;

      const worldX = (agent.position.x / GRID_WIDTH) * WORLD_W;
      if (worldX >= 70) continue; // inside rock

      // Use the z-coordinate (set at spawn to -depth)
      const depthM = Math.abs(agent.position.z);

      visible.push({
        screenX: this._worldXToScreenX(worldX),
        screenY: this._depthToY(depthM),
        depthM,
        speciesId: species.id,
        nameKo: species.nameKo,
      });
    }

    // Draw deepest first so shallow agents appear on top
    visible.sort((a, b) => b.depthM - a.depthM);

    let labelCount = 0;
    for (const v of visible) {
      const hex = SPECIES_COLOR[v.speciesId] ?? '#50C8FF';
      const baseSize = SPECIES_SIZE[v.speciesId] ?? 3;
      const r = baseSize * 0.7;

      ctx.fillStyle = hexToRgba(hex, 0.65);
      ctx.strokeStyle = hexToRgba(hex, 0.85);
      ctx.lineWidth = 0.5;

      ctx.beginPath();
      ctx.arc(v.screenX, v.screenY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (r >= 2 && labelCount < 50) {
        ctx.fillStyle = 'rgba(220,255,220,0.60)';
        ctx.fillText(v.nameKo, v.screenX + r + 2, v.screenY);
        labelCount++;
      }
    }

    ctx.restore();
  }

  private _drawFeatureLabels(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = '9px monospace';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'center';

    const features = [
      { worldX: 40, depthM: 3,  label: '▲ 암초①', color: '#60c080' },
      { worldX: 55, depthM: 2,  label: '▲ 암초②', color: '#60c080' },
      { worldX: 25, depthM: 17, label: '▽ 골①(수로)', color: '#c0a050' },
      { worldX: 46, depthM: 16, label: '▽ 골②', color: '#c0a050' },
      { worldX: 62, depthM: 5,  label: '⌐ 턱(선반)', color: '#80b0c0' },
      { worldX: 15, depthM: 18, label: '모래밭', color: '#c0b080' },
    ];

    for (const f of features) {
      const x = this._worldXToScreenX(f.worldX);
      const y = this._depthToY(f.depthM);
      ctx.fillStyle = f.color;
      ctx.fillText(f.label, x, y - 4);
    }

    ctx.restore();
  }

  private _drawWaterSurface(ctx: CanvasRenderingContext2D, time: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(100,200,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= CANVAS_WIDTH; x += 3) {
      const y = SURFACE_Y
        + Math.sin(x * 0.03 + time * 0.002) * 1.5
        + Math.sin(x * 0.07 + time * 0.003) * 0.8;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private _drawLegend(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    const lx = CANVAS_WIDTH - 130;
    const ly = SURFACE_Y + 8;
    const lw = 122;
    const lh = 88;

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(lx, ly, lw, lh, 4);
    ctx.fill();

    ctx.font = '8px monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    const items = [
      { sym: '▲', label: '암초 (리프)',    col: '#60c080' },
      { sym: '▽', label: '골 (수로/협곡)', col: '#c0a050' },
      { sym: '⌐', label: '턱 (선반/단)',   col: '#80b0c0' },
      { sym: '—', label: '등심선 (수심)',   col: 'rgba(100,180,255,0.6)' },
      { sym: '|', label: '해초 식생',       col: 'rgba(0,200,80,0.6)' },
      { sym: '●', label: '어류/생물 위치',  col: '#50C8FF' },
    ];

    let y = ly + 6;
    for (const item of items) {
      ctx.fillStyle = item.col;
      ctx.fillText(item.sym, lx + 6, y);
      ctx.fillStyle = '#c0c0c0';
      ctx.fillText(item.label, lx + 18, y);
      y += 13;
    }

    ctx.restore();
  }
}
