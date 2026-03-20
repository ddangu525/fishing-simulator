import { CANVAS_WIDTH } from '../core/types';
import { CameraRegions } from './camera';

// Fisherman pixel-art colors
const C_BOOTS   = '#1a1410';
const C_PANTS   = '#3a5028';
const C_JACKET  = '#b83030';
const C_SKIN    = '#d4a070';
const C_HAT     = '#2a4a6a';
const C_ROD     = '#8a7050';
const C_LINE    = 'rgba(200,220,240,0.8)';
const C_TACKLE  = '#2a5a2a';
const C_BUCKET  = '#787878';

export class FishermanRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    regions: CameraRegions,
    cameraAngle: number, // 30–60 degrees
  ): void {
    const { rockStartY, horizonY } = regions;

    // Figure is centered at 55% x, standing on rock surface
    const figX = Math.round(CANVAS_WIDTH * 0.55);
    const figBaseY = rockStartY; // feet at rock surface

    // Scale: 30°→tall, 60°→small
    const t = (cameraAngle - 30) / 30; // 0 at 30°, 1 at 60°
    const scale = 1.0 - t * 0.42; // 30°→1.0, 60°→0.58
    const totalH = Math.round(56 * scale);

    this._drawEquipment(ctx, figX, figBaseY, scale, t);
    this._drawFigure(ctx, figX, figBaseY, totalH, scale, t);
    this._drawRod(ctx, figX, figBaseY, totalH, scale, horizonY, t);
  }

  // -------------------------------------------------------------------------
  // Fishing equipment beside the fisherman
  // -------------------------------------------------------------------------
  private _drawEquipment(
    ctx: CanvasRenderingContext2D,
    figX: number,
    figBaseY: number,
    scale: number,
    _t: number,
  ): void {
    const s = scale;

    // Tackle box (left side)
    const tbW = Math.round(20 * s);
    const tbH = Math.round(12 * s);
    const tbX = figX - Math.round(36 * s);
    const tbY = figBaseY - tbH;
    ctx.fillStyle = C_TACKLE;
    ctx.fillRect(tbX, tbY, tbW, tbH);
    // Latch highlight
    ctx.fillStyle = '#c0c040';
    ctx.fillRect(tbX + Math.round(tbW / 2) - 2, tbY + 2, 4, Math.round(tbH - 4));

    // Bucket (right side)
    const bkW = Math.round(14 * s);
    const bkH = Math.round(16 * s);
    const bkX = figX + Math.round(22 * s);
    const bkY = figBaseY - bkH;
    ctx.fillStyle = C_BUCKET;
    ctx.fillRect(bkX, bkY, bkW, bkH);
    // Bucket top highlight
    ctx.fillStyle = '#a0a0a0';
    ctx.fillRect(bkX, bkY, bkW, 2);
    // Handle
    ctx.strokeStyle = '#909090';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(bkX + Math.round(bkW / 2), bkY - 3, Math.round(bkW * 0.45), Math.PI, 0);
    ctx.stroke();
  }

  // -------------------------------------------------------------------------
  // Pixel-art fisherman figure (from behind)
  // -------------------------------------------------------------------------
  private _drawFigure(
    ctx: CanvasRenderingContext2D,
    figX: number,
    figBaseY: number,
    totalH: number,
    scale: number,
    t: number,
  ): void {
    const s = scale;
    // Heights for body parts as fractions of total
    const bootH   = Math.round(totalH * 0.14);
    const legH    = Math.round(totalH * 0.28);
    const bodyH   = Math.round(totalH * 0.28);
    const headH   = Math.round(totalH * 0.16);
    const hatH    = Math.round(totalH * 0.14);

    const bodyW   = Math.round(18 * s);
    const legW    = Math.round(8  * s);
    const headW   = Math.round(12 * s);
    const hatW    = Math.round(16 * s);
    const bootW   = Math.round(10 * s);

    let y = figBaseY;

    // --- Boots ---
    if (t < 0.9) {
      ctx.fillStyle = C_BOOTS;
      // Left boot
      ctx.fillRect(figX - Math.round(legW * 0.9), y - bootH, bootW, bootH);
      // Right boot
      ctx.fillRect(figX + Math.round(legW * 0.1), y - bootH, bootW, bootH);
    }
    y -= bootH;

    // --- Legs ---
    if (t < 0.85) {
      ctx.fillStyle = C_PANTS;
      ctx.fillRect(figX - Math.round(legW * 0.9), y - legH, legW, legH);
      ctx.fillRect(figX + Math.round(legW * 0.1), y - legH, legW, legH);
    }
    y -= legH;

    // --- Body / jacket ---
    ctx.fillStyle = C_JACKET;
    ctx.fillRect(figX - Math.round(bodyW / 2), y - bodyH, bodyW, bodyH);
    // Jacket pocket detail (if big enough)
    if (scale > 0.75) {
      ctx.fillStyle = '#8a2020';
      ctx.fillRect(figX - Math.round(bodyW / 2) + 2, y - Math.round(bodyH * 0.4), Math.round(5 * s), Math.round(4 * s));
    }
    y -= bodyH;

    // --- Head ---
    if (t < 0.95) {
      ctx.fillStyle = C_SKIN;
      ctx.fillRect(
        figX - Math.round(headW / 2),
        y - headH,
        headW,
        headH,
      );
    }
    y -= headH;

    // --- Hat (always visible) ---
    ctx.fillStyle = C_HAT;
    const hatX = figX - Math.round(hatW / 2);
    // Hat brim (slightly wider)
    const brimW = Math.round(hatW * 1.3);
    ctx.fillRect(figX - Math.round(brimW / 2), y - Math.round(hatH * 0.25), brimW, Math.round(hatH * 0.25));
    // Hat crown
    ctx.fillRect(hatX, y - hatH, hatW, Math.round(hatH * 0.8));
    // Hat band detail
    ctx.fillStyle = '#1a3050';
    ctx.fillRect(hatX, y - Math.round(hatH * 0.35), hatW, Math.round(2 * s));
  }

  // -------------------------------------------------------------------------
  // Fishing rod + line
  // -------------------------------------------------------------------------
  private _drawRod(
    ctx: CanvasRenderingContext2D,
    figX: number,
    figBaseY: number,
    totalH: number,
    scale: number,
    horizonY: number,
    _t: number,
  ): void {
    const s = scale;

    // Rod base: held at shoulder height, extends forward and up
    const shoulderY = figBaseY - Math.round(totalH * 0.55);
    const handX = figX + Math.round(10 * s);

    // Rod tip: extends toward the sea (forward = up on screen)
    const rodLen = Math.round(70 * s);
    const tipX = handX + Math.round(rodLen * 0.7);
    const tipY = shoulderY - Math.round(rodLen * 0.6);

    // Rod body (thick pixel block near hand, tapers)
    ctx.strokeStyle = C_ROD;
    ctx.lineWidth = Math.max(1, Math.round(3 * s));
    ctx.beginPath();
    ctx.moveTo(handX, shoulderY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Fishing line: from tip down to water surface
    const waterY = horizonY + Math.round((figBaseY - horizonY) * 0.6); // somewhere on sea
    const lineEndX = tipX + Math.round(20 * s);

    ctx.strokeStyle = C_LINE;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(lineEndX, waterY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bobber at line end
    ctx.fillStyle = '#e83020';
    ctx.fillRect(lineEndX - 2, waterY - 2, 4, 4);
    ctx.fillStyle = '#f0f0f0';
    ctx.fillRect(lineEndX - 2, waterY - 2, 4, 2);
  }
}
