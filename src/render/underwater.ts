import { Camera, CameraRegions } from './camera';
import { TerrainGrid } from '../core/terrain';
import { FishAgent, CellType, GRID_WIDTH, GRID_HEIGHT } from '../core/types';
import { getSpecies } from '../data/fish-species';

// ── Public interface ──────────────────────────────────────────────────────────

export interface UnderwaterData {
  terrain: TerrainGrid;
  velocityX: Float32Array;
  velocityY: Float32Array;
  plankton: Float32Array;
  agents: FishAgent[];
  surfaceTemp: number;
  bottomTemp: number;
}

// ── Constants ─────────────────────────────────────────────────────────────────

/** Simulation world dimensions (meters) */
const WORLD_W = 100;
const WORLD_H = 50;

/** Depth contour levels in meters */
const DEPTH_CONTOURS = [3, 6, 9, 12, 15];

/** Downsampling strides for current arrows */
const CURRENT_STEP_X = 20;
const CURRENT_STEP_Y = 20;

/** Downsampling strides for temperature heatmap */
const TEMP_STEP_X = 50;
const TEMP_STEP_Y = 50;

/** Downsampling strides for plankton density */
const PLANKTON_STEP_X = 50;
const PLANKTON_STEP_Y = 50;

/** Maximum arrow length in screen pixels */
const MAX_ARROW_PX = 18;

// ── Species visual identity ──────────────────────────────────────────────────

/** Unique hex color per species (inspired by real-life fish colors) */
export const SPECIES_COLOR: Record<string, string> = {
  // Fish
  black_bream:    '#7B8FA0', // 감성돔 — steel blue
  red_bream:      '#E06070', // 참돔 — coral red
  rockfish:       '#A06040', // 볼락 — warm brown
  black_rockfish: '#606080', // 우럭 — slate
  sea_bass:       '#C0D0E0', // 농어 — bright silver
  girella:        '#408060', // 벵에돔 — teal green
  parrotfish:     '#8888A0', // 돌돔 — pewter
  mullet:         '#70A070', // 숭어 — sage green
  halfbeak:       '#A0D0E0', // 학꽁치 — sky blue
  mackerel:       '#3080B0', // 고등어 — ocean blue
  horse_mackerel: '#C0B060', // 전갱이 — gold
  greenling:      '#509050', // 쥐노래미 — forest green
  surf_perch:     '#D0A870', // 망상어 — sand
  puffer:         '#E0D080', // 복어 — pale gold
  flounder:       '#907050', // 넙치 — earth brown
  // Invertebrates
  spear_squid:    '#B080D0', // 무늬오징어 — lavender
  octopus:        '#C04040', // 문어 — crimson
  blue_crab:      '#4080C0', // 꽃게 — royal blue
  sea_urchin:     '#704090', // 성게 — deep purple
  starfish:       '#E08030', // 불가사리 — bright orange
  barnacle:       '#A0A090', // 따개비 — stone gray
  mussel:         '#303060', // 홍합 — navy
  top_shell:      '#806040', // 소라 — walnut
};

/** Base ellipse radius (px) per species — roughly proportional to real body size */
export const SPECIES_SIZE: Record<string, number> = {
  black_bream: 4,    red_bream: 5,      rockfish: 3.5,
  black_rockfish: 5, sea_bass: 7,       girella: 4,
  parrotfish: 5,     mullet: 5,         halfbeak: 3,
  mackerel: 3.5,     horse_mackerel: 3, greenling: 3.5,
  surf_perch: 2.5,   puffer: 4,         flounder: 6,
  spear_squid: 4,    octopus: 5,        blue_crab: 3,
  sea_urchin: 2,     starfish: 3,       barnacle: 1.5,
  mussel: 1.5,       top_shell: 2,
};

export function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
}

// ── UnderwaterRenderer ────────────────────────────────────────────────────────

export class UnderwaterRenderer {
  /**
   * Render all omniscient underwater overlay layers.
   * Must only be called when viewMode === 'omniscient'.
   */
  render(
    ctx: CanvasRenderingContext2D,
    regions: CameraRegions,
    camera: Camera,
    simData: UnderwaterData,
  ): void {
    const { horizonY, rockStartY } = regions;
    if (rockStartY <= horizonY) return;

    ctx.save();
    // Clip to sea band so nothing bleeds into sky or rock
    ctx.beginPath();
    ctx.rect(0, horizonY, ctx.canvas.width, rockStartY - horizonY);
    ctx.clip();

    this._drawSeaOverlay(ctx, regions);
    this._drawDepthContours(ctx, regions, camera, simData.terrain);
    this._drawCurrentArrows(ctx, regions, camera, simData.velocityX, simData.velocityY);
    this._drawTemperatureHeatmap(ctx, regions, camera, simData.surfaceTemp, simData.bottomTemp);
    this._drawPlanktonDensity(ctx, regions, camera, simData.plankton);
    this._drawSeaweed(ctx, regions, camera, simData.terrain);
    this._drawAgents(ctx, camera, simData.agents);

    ctx.restore();
  }

  // ── Layer 1: semi-transparent sea overlay ──────────────────────────────────

  private _drawSeaOverlay(
    ctx: CanvasRenderingContext2D,
    regions: CameraRegions,
  ): void {
    const { horizonY, rockStartY } = regions;
    ctx.fillStyle = 'rgba(10,40,70,0.3)';
    ctx.fillRect(0, horizonY, ctx.canvas.width, rockStartY - horizonY);
  }

  // ── Layer 2: terrain depth contour lines (등심선) ─────────────────────────

  private _drawDepthContours(
    ctx: CanvasRenderingContext2D,
    _regions: CameraRegions,
    camera: Camera,
    terrain: TerrainGrid,
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(0,255,136,0.25)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    ctx.font = '8px monospace';
    ctx.fillStyle = 'rgba(0,255,136,0.6)';
    ctx.textBaseline = 'bottom';

    for (const targetDepth of DEPTH_CONTOURS) {
      ctx.beginPath();
      let firstPoint = true;
      let labelDrawn = false;

      // March along world X in 1m steps; for each X find the worldY where depth ≈ targetDepth
      for (let wx = 0; wx <= WORLD_W; wx += 0.5) {
        // Sample the terrain depth at this world-X across depth-Y
        // In the simulation: terrain grid x maps to worldX via GRID_WIDTH/WORLD_W
        // terrain grid y maps to depth (y=0 is surface, y=GRID_HEIGHT is max depth)
        const gx = Math.round((wx / WORLD_W) * (terrain.width - 1));

        // Find the terrain y-row where depth transitions through targetDepth
        // Depth in terrain is stored as meters (getDepth returns depth in meters)
        // We scan along y-axis looking for cells near targetDepth
        let foundWY: number | null = null;
        for (let gy = 0; gy < terrain.height - 1; gy++) {
          const d0 = terrain.getDepth(gx, gy);
          const d1 = terrain.getDepth(gx, gy + 1);
          if ((d0 <= targetDepth && d1 >= targetDepth) || (d0 >= targetDepth && d1 <= targetDepth)) {
            // Linear interpolation to find fractional y
            const frac = d1 !== d0 ? (targetDepth - d0) / (d1 - d0) : 0.5;
            const gyFrac = gy + frac;
            // Map grid y to world y: gy=0 → worldY=WORLD_H (near), gy=GRID_HEIGHT → worldY=0 (far)
            foundWY = WORLD_H - (gyFrac / (terrain.height - 1)) * WORLD_H;
            break;
          }
        }

        if (foundWY === null) continue;

        const sp = camera.worldToScreen(wx, foundWY);
        if (firstPoint) {
          ctx.moveTo(sp.x, sp.y);
          firstPoint = false;
        } else {
          ctx.lineTo(sp.x, sp.y);
        }

        // Draw label once near the middle of the contour
        if (!labelDrawn && wx >= WORLD_W * 0.5 - 0.5 && wx <= WORLD_W * 0.5 + 0.5) {
          ctx.save();
          ctx.setLineDash([]);
          ctx.fillText(`${targetDepth}m`, sp.x + 2, sp.y - 1);
          ctx.restore();
          labelDrawn = true;
        }
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  // ── Layer 3: current arrows (조류 벡터) ────────────────────────────────────

  private _drawCurrentArrows(
    ctx: CanvasRenderingContext2D,
    _regions: CameraRegions,
    camera: Camera,
    velocityX: Float32Array,
    velocityY: Float32Array,
  ): void {
    ctx.save();

    // Number of blocks in each dimension
    const blocksX = Math.ceil(GRID_WIDTH / CURRENT_STEP_X);
    const blocksY = Math.ceil(GRID_HEIGHT / CURRENT_STEP_Y);

    for (let bx = 0; bx < blocksX; bx++) {
      for (let by = 0; by < blocksY; by++) {
        // Average vx/vy over the block
        let sumVx = 0;
        let sumVy = 0;
        let count = 0;

        const x0 = bx * CURRENT_STEP_X;
        const y0 = by * CURRENT_STEP_Y;
        const x1 = Math.min(x0 + CURRENT_STEP_X, GRID_WIDTH);
        const y1 = Math.min(y0 + CURRENT_STEP_Y, GRID_HEIGHT);

        for (let gx = x0; gx < x1; gx++) {
          for (let gy = y0; gy < y1; gy++) {
            const idx = gy * GRID_WIDTH + gx;
            sumVx += velocityX[idx];
            sumVy += velocityY[idx];
            count++;
          }
        }

        if (count === 0) continue;
        const avgVx = sumVx / count;
        const avgVy = sumVy / count;
        const speed = Math.sqrt(avgVx * avgVx + avgVy * avgVy);
        if (speed < 1e-6) continue;

        // Block center in grid coordinates → world coordinates
        const centerGx = (x0 + x1) / 2;
        const centerGy = (y0 + y1) / 2;
        const worldX = (centerGx / GRID_WIDTH) * WORLD_W;
        const worldY = WORLD_H - (centerGy / GRID_HEIGHT) * WORLD_H;

        const origin = camera.worldToScreen(worldX, worldY);

        // Arrow direction: vx maps to screen X, vy maps to screen Y (inverted)
        const norm = speed;
        const dx = (avgVx / norm) * Math.min(speed * MAX_ARROW_PX, MAX_ARROW_PX);
        const dy = -(avgVy / norm) * Math.min(speed * MAX_ARROW_PX, MAX_ARROW_PX);

        const opacity = Math.min(0.95, 0.3 + speed * 0.35);
        ctx.strokeStyle = `rgba(0,200,255,${opacity.toFixed(2)})`;
        ctx.fillStyle   = `rgba(0,200,255,${opacity.toFixed(2)})`;
        ctx.lineWidth = 1;

        this._drawArrow(ctx, origin.x, origin.y, origin.x + dx, origin.y + dy);
      }
    }

    ctx.restore();
  }

  /** Draw a line with an arrowhead at (x2,y2). */
  private _drawArrow(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Arrowhead (small triangle)
    const headLen = Math.min(4, len * 0.4);
    const angle = Math.atan2(dy, dx);
    const spread = Math.PI / 6;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - spread),
      y2 - headLen * Math.sin(angle - spread),
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + spread),
      y2 - headLen * Math.sin(angle + spread),
    );
    ctx.closePath();
    ctx.fill();
  }

  // ── Layer 4: temperature heatmap ──────────────────────────────────────────

  private _drawTemperatureHeatmap(
    ctx: CanvasRenderingContext2D,
    _regions: CameraRegions,
    camera: Camera,
    surfaceTemp: number,
    bottomTemp: number,
  ): void {
    ctx.save();

    const blocksX = Math.ceil(GRID_WIDTH / TEMP_STEP_X);
    const blocksY = Math.ceil(GRID_HEIGHT / TEMP_STEP_Y);

    for (let bx = 0; bx < blocksX; bx++) {
      for (let by = 0; by < blocksY; by++) {
        const x0 = bx * TEMP_STEP_X;
        const y0 = by * TEMP_STEP_Y;
        const x1 = Math.min(x0 + TEMP_STEP_X, GRID_WIDTH);
        const y1 = Math.min(y0 + TEMP_STEP_Y, GRID_HEIGHT);

        const centerGy = (y0 + y1) / 2;

        // Depth fraction: gy=0 is surface, gy=GRID_HEIGHT is bottom
        const depthFrac = centerGy / GRID_HEIGHT;

        // Blend between warm (surface) and cold (deep)
        // t=0 → warm rgba(255,100,50,0.08), t=1 → cold rgba(50,100,255,0.08)
        const r = Math.round(255 * (1 - depthFrac) + 50 * depthFrac);
        const g = 100;
        const b = Math.round(50  * (1 - depthFrac) + 255 * depthFrac);

        // Temperature-influenced opacity boost (valid range ~0–30°C)
        const temp  = surfaceTemp + (bottomTemp - surfaceTemp) * depthFrac;
        const tempNorm = Math.max(0, Math.min(1, temp / 30));
        const alpha = 0.04 + tempNorm * 0.04; // 0.04–0.08

        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;

        // Map block corners to screen coords
        const worldX0 = (x0 / GRID_WIDTH) * WORLD_W;
        const worldX1 = (x1 / GRID_WIDTH) * WORLD_W;
        const worldY0 = WORLD_H - (y0 / GRID_HEIGHT) * WORLD_H;
        const worldY1 = WORLD_H - (y1 / GRID_HEIGHT) * WORLD_H;

        // Screen quad (trapezoid): use four corners
        const tl = camera.worldToScreen(worldX0, worldY0);
        const tr = camera.worldToScreen(worldX1, worldY0);
        const br = camera.worldToScreen(worldX1, worldY1);
        const bl = camera.worldToScreen(worldX0, worldY1);

        ctx.beginPath();
        ctx.moveTo(tl.x, tl.y);
        ctx.lineTo(tr.x, tr.y);
        ctx.lineTo(br.x, br.y);
        ctx.lineTo(bl.x, bl.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // ── Layer 5: plankton density ─────────────────────────────────────────────

  private _drawPlanktonDensity(
    ctx: CanvasRenderingContext2D,
    _regions: CameraRegions,
    camera: Camera,
    plankton: Float32Array,
  ): void {
    // Plankton grid dimensions from types.ts: 250 × 125
    const PW = 250;
    const PH = 125;

    ctx.save();

    const blocksX = Math.ceil(PW / PLANKTON_STEP_X);
    const blocksY = Math.ceil(PH / PLANKTON_STEP_Y);

    // Find max value for normalisation
    let maxVal = 0;
    for (let i = 0; i < plankton.length; i++) {
      if (plankton[i] > maxVal) maxVal = plankton[i];
    }
    if (maxVal < 1e-9) {
      ctx.restore();
      return;
    }

    for (let bx = 0; bx < blocksX; bx++) {
      for (let by = 0; by < blocksY; by++) {
        const x0 = bx * PLANKTON_STEP_X;
        const y0 = by * PLANKTON_STEP_Y;
        const x1 = Math.min(x0 + PLANKTON_STEP_X, PW);
        const y1 = Math.min(y0 + PLANKTON_STEP_Y, PH);

        let sum = 0;
        let count = 0;
        for (let px = x0; px < x1; px++) {
          for (let py = y0; py < y1; py++) {
            sum += plankton[py * PW + px];
            count++;
          }
        }
        if (count === 0) continue;
        const avg = sum / count;
        const norm = avg / maxVal; // 0–1

        if (norm < 0.01) continue;

        const centerPx = (x0 + x1) / 2;
        const centerPy = (y0 + y1) / 2;

        // Map plankton grid → world coords
        const worldX = (centerPx / PW) * WORLD_W;
        const worldY = WORLD_H - (centerPy / PH) * WORLD_H;

        const sp = camera.worldToScreen(worldX, worldY);

        // Dot radius: 1–4 px proportional to density
        const radius = 1 + norm * 3;
        // Opacity: 0.25–0.40
        const alpha = 0.25 + norm * 0.15;

        ctx.fillStyle = `rgba(0,255,100,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // ── Layer 6: seaweed on solid terrain cells ───────────────────────────────

  private _drawSeaweed(
    ctx: CanvasRenderingContext2D,
    _regions: CameraRegions,
    camera: Camera,
    terrain: TerrainGrid,
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(0,200,80,0.55)';
    ctx.lineWidth = 1;

    // Sample the terrain at a coarse grid to keep draw calls manageable
    const stepX = 20;
    const stepY = 20;

    for (let gx = 0; gx < terrain.width; gx += stepX) {
      for (let gy = 0; gy < terrain.height; gy += stepY) {
        if (terrain.getCellType(gx, gy) !== CellType.Solid) continue;

        // Check that at least one neighbour above is Fluid (i.e. this is a surface solid cell)
        if (gy <= 0) continue;
        const above = terrain.getCellType(gx, gy - 1);
        if (above !== CellType.Fluid && above !== CellType.Sand) continue;

        const worldX = (gx / terrain.width) * WORLD_W;
        const worldY = WORLD_H - (gy / terrain.height) * WORLD_H;

        const base = camera.worldToScreen(worldX, worldY);
        const tip  = camera.worldToScreen(worldX, worldY + 0.5);

        // Draw a small wavy green pixel line (seaweed blade)
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        // Slight horizontal sway for visual interest
        const swayX = Math.sin(gx * 0.3 + gy * 0.7) * 2;
        ctx.quadraticCurveTo(
          (base.x + tip.x) / 2 + swayX,
          (base.y + tip.y) / 2,
          tip.x + swayX,
          tip.y,
        );
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // ── Layer 7: fish / invertebrate agents ──────────────────────────────────

  private _drawAgents(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    agents: FishAgent[],
  ): void {
    ctx.save();
    ctx.font = '7px monospace';
    ctx.textBaseline = 'middle';

    // Pre-compute world positions for visible agents
    const visible: Array<{
      worldX: number;
      worldY: number;
      speciesId: string;
      category: string;
      nameKo: string;
    }> = [];

    for (const agent of agents) {
      if (!agent.isActive) continue;
      const species = getSpecies(agent.speciesId);
      if (!species) continue;

      visible.push({
        worldX: (agent.position.x / GRID_WIDTH) * WORLD_W,
        worldY: WORLD_H - (agent.position.y / GRID_HEIGHT) * WORLD_H,
        speciesId: species.id,
        category: species.category,
        nameKo: species.nameKo,
      });
    }

    // Sort by worldY descending: farthest (large worldY) drawn first,
    // so near agents paint on top — proper depth ordering.
    visible.sort((a, b) => b.worldY - a.worldY);

    for (const v of visible) {
      const sp = camera.worldToScreen(v.worldX, v.worldY);

      // Depth fraction: 0 = near fisherman, 1 = far horizon
      const depthFrac = v.worldY / WORLD_H;

      // Perspective scale: near = 1.0, far = 0.3
      const perspScale = 1.0 - depthFrac * 0.7;

      // Species-specific base size
      const baseSize = SPECIES_SIZE[v.speciesId] ?? 3;
      const rx = baseSize * perspScale;
      const ry = rx * 0.55;

      // Skip agents too small to meaningfully see
      if (rx < 0.5) continue;

      // Species-unique color with depth-based alpha
      const hex = SPECIES_COLOR[v.speciesId] ?? (v.category === 'invertebrate' ? '#FFB43C' : '#50C8FF');
      const fillAlpha = 0.25 + perspScale * 0.50;   // 0.25 (far) → 0.75 (near)
      const strokeAlpha = Math.min(1, fillAlpha + 0.2);

      ctx.fillStyle   = hexToRgba(hex, fillAlpha);
      ctx.strokeStyle = hexToRgba(hex, strokeAlpha);
      ctx.lineWidth   = perspScale > 0.6 ? 0.8 : 0.4;

      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Labels only for agents large enough on screen (near + big species)
      if (rx >= 2.5) {
        ctx.fillStyle = `rgba(220,255,220,${(fillAlpha * 0.9).toFixed(2)})`;
        ctx.fillText(v.nameKo, sp.x + rx + 2, sp.y);
      }
    }

    ctx.restore();
  }
}
