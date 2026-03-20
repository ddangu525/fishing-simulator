import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../core/types';
import { CameraRegions } from './camera';

// Pixel-art palette for gallic rock (갯바위)
const ROCK_COLORS = ['#4a3828', '#5a4838', '#3e2c1c', '#6a5848'];
const ROCK_WET    = ['#3a3440', '#2e2a38', '#433848'];
const CRACK_COLOR = '#2a1c10';

export class RockRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    regions: CameraRegions,
    waterLevel: number, // 0–1, percentage of sea area
  ): void {
    const { rockStartY } = regions;
    const bottom = CANVAS_HEIGHT;
    const rockH = bottom - rockStartY;
    if (rockH <= 0) return;

    // Compute top edge profile (irregular sin waves)
    const topEdge = this._buildTopEdge(rockStartY, CANVAS_WIDTH);

    // Draw rock body
    this._drawRockBody(ctx, topEdge, rockStartY, bottom);

    // Wet zone near water line
    const seaBottom = rockStartY; // sea meets rock here
    const wetBandH = Math.round(rockH * 0.18 + waterLevel * rockH * 0.06);
    this._drawWetZone(ctx, topEdge, seaBottom, wetBandH);

    // Tide pools
    this._drawTidePools(ctx, topEdge, seaBottom, rockH, waterLevel);

    // Cracks
    this._drawCracks(ctx, topEdge, rockStartY, bottom);
  }

  // -------------------------------------------------------------------------
  // Top edge profile — irregular sinusoidal bumps
  // -------------------------------------------------------------------------
  private _buildTopEdge(rockStartY: number, width: number): Float32Array {
    const edge = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const n =
        Math.sin(x * 0.025) * 6 +
        Math.sin(x * 0.07 + 1.3) * 3 +
        Math.sin(x * 0.18 + 2.7) * 2 +
        Math.sin(x * 0.4 + 0.9) * 1;
      edge[x] = rockStartY + n;
    }
    return edge;
  }

  // -------------------------------------------------------------------------
  // Rock body — pixelated 4-6px color blocks
  // -------------------------------------------------------------------------
  private _drawRockBody(
    ctx: CanvasRenderingContext2D,
    topEdge: Float32Array,
    _rockStartY: number,
    bottom: number,
  ): void {
    const BLOCK = 5; // pixel block size
    const W = topEdge.length;

    for (let bx = 0; bx < W; bx += BLOCK) {
      for (let by = Math.floor(topEdge[bx] / BLOCK) * BLOCK; by < bottom; by += BLOCK) {
        // Skip if above the top edge at this x
        if (by + BLOCK < topEdge[bx]) continue;

        // Deterministic "random" color using position hash
        const idx = _hash(bx, by) % ROCK_COLORS.length;
        ctx.fillStyle = ROCK_COLORS[idx];

        // Clip top block to edge
        const drawY = Math.max(by, Math.round(topEdge[bx]));
        ctx.fillRect(bx, drawY, Math.min(BLOCK, W - bx), by + BLOCK - drawY);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Wet zone — darker/bluer band at top of rock
  // -------------------------------------------------------------------------
  private _drawWetZone(
    ctx: CanvasRenderingContext2D,
    topEdge: Float32Array,
    seaBottom: number,
    bandH: number,
  ): void {
    const BLOCK = 5;
    const W = topEdge.length;
    const wetBottom = seaBottom + bandH;

    ctx.save();
    ctx.globalAlpha = 0.65;

    for (let bx = 0; bx < W; bx += BLOCK) {
      const edgeY = Math.round(topEdge[bx]);
      const startY = edgeY;
      const endY = Math.min(wetBottom, edgeY + bandH);

      for (let by = startY; by < endY; by += BLOCK) {
        const idx = _hash(bx + 99, by + 7) % ROCK_WET.length;
        ctx.fillStyle = ROCK_WET[idx];
        ctx.fillRect(bx, by, Math.min(BLOCK, W - bx), Math.min(BLOCK, endY - by));
      }
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Tide pools — small dark blue rectangles near water line
  // -------------------------------------------------------------------------
  private _drawTidePools(
    ctx: CanvasRenderingContext2D,
    topEdge: Float32Array,
    seaBottom: number,
    rockH: number,
    waterLevel: number,
  ): void {
    // Place ~4 tide pools at deterministic positions
    const pools = [
      { xFrac: 0.12, offset: 0.05 },
      { xFrac: 0.35, offset: 0.08 },
      { xFrac: 0.62, offset: 0.04 },
      { xFrac: 0.82, offset: 0.09 },
    ];

    const maxVisible = Math.round(rockH * (0.15 + waterLevel * 0.10));

    for (const pool of pools) {
      const px = Math.round(pool.xFrac * CANVAS_WIDTH);
      const edgeY = Math.round(topEdge[Math.min(px, topEdge.length - 1)]);
      const py = edgeY + Math.round(pool.offset * rockH * 0.5);

      // Only draw if within wet zone
      if (py > seaBottom + maxVisible) continue;

      const pw = 18 + Math.round(_hashF(pool.xFrac) * 24);
      const ph = 6 + Math.round(_hashF(pool.offset) * 6);

      // Pool water
      ctx.fillStyle = '#1a3a58';
      ctx.fillRect(px, py, pw, ph);
      // Highlight
      ctx.fillStyle = '#2a5a80';
      ctx.fillRect(px + 2, py + 1, pw - 4, 2);
    }
  }

  // -------------------------------------------------------------------------
  // Cracks — thin darker lines
  // -------------------------------------------------------------------------
  private _drawCracks(
    ctx: CanvasRenderingContext2D,
    topEdge: Float32Array,
    rockStartY: number,
    bottom: number,
  ): void {
    const W = CANVAS_WIDTH;
    const H = bottom - rockStartY;

    // Fixed crack definitions
    const cracks = [
      { x: 0.18, y: 0.2, dx: 0.8, dy: 2.5, len: 40 },
      { x: 0.42, y: 0.3, dx: -0.4, dy: 3,   len: 55 },
      { x: 0.67, y: 0.15, dx: 1.2, dy: 2,   len: 35 },
      { x: 0.28, y: 0.55, dx: 0.6, dy: 2.8, len: 45 },
      { x: 0.78, y: 0.45, dx: -0.9, dy: 2.4, len: 38 },
    ];

    ctx.save();
    ctx.strokeStyle = CRACK_COLOR;
    ctx.lineWidth = 1;

    for (const crack of cracks) {
      const startX = crack.x * W;
      const edgeY = topEdge[Math.min(Math.round(startX), topEdge.length - 1)];
      const startY = edgeY + crack.y * H;

      ctx.beginPath();
      ctx.moveTo(startX, startY);

      let cx = startX;
      let cy = startY;
      const steps = Math.round(crack.len / 4);

      for (let i = 0; i < steps; i++) {
        const jitter = (Math.sin(i * 7.3 + crack.x * 100) * 1.5);
        cx += crack.dx + jitter;
        cy += crack.dy;
        if (cy > bottom) break;
        ctx.lineTo(Math.round(cx), Math.round(cy));
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function _hash(x: number, y: number): number {
  let n = x * 374761393 + y * 668265263;
  n = ((n ^ (n >> 13)) * 1274126177) >>> 0;
  return n;
}

function _hashF(v: number): number {
  return (_hash(Math.round(v * 1000), 42) % 1000) / 1000;
}
