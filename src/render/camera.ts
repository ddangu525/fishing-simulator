import { CANVAS_WIDTH, CANVAS_HEIGHT, Vec2 } from '../core/types';

const MIN_ANGLE = 30;
const MAX_ANGLE = 60;
const DEFAULT_ANGLE = 45;

const MIN_YAW = -45;
const MAX_YAW = 45;
const DEFAULT_YAW = 0;

// World coordinate space:
//   X: 0–100m (east–west)
//   Y: 0–50m  (south–north, 0 = near fisherman, 50 = far horizon)
const MAX_VIEW_DIST = 50;

export interface CameraRegions {
  horizonY: number;
  rockStartY: number;
  skyHeight: number;
  seaHeight: number;
  rockHeight: number;
}

/**
 * Pseudo-3D trapezoid projection camera.
 *
 * Screen layout (top → bottom):
 *   [0 .. horizonY)     — sky
 *   [horizonY .. rockStartY) — sea
 *   [rockStartY .. CANVAS_HEIGHT) — rock / foreground
 *
 * Angle semantics:
 *   30° = shallow look → horizon is low (large horizonY), lots of sky, lots of rock
 *   60° = steep look → horizon is high (small horizonY), more sea visible
 */
export class Camera {
  private angle: number = DEFAULT_ANGLE;
  private yaw: number = DEFAULT_YAW;

  getAngle(): number {
    return this.angle;
  }

  setAngle(deg: number): void {
    this.angle = Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, deg));
  }

  getYaw(): number {
    return this.yaw;
  }

  setYaw(deg: number): void {
    this.yaw = Math.max(MIN_YAW, Math.min(MAX_YAW, deg));
  }

  /**
   * Compute screen region boundaries based on current angle.
   *
   * angle range [30, 60] maps:
   *   horizonY:   from ~55% height (30°) down to ~30% height (60°)
   *   rockStartY: from ~90% height (30°) down to ~80% height (60°)
   */
  getRegions(): CameraRegions {
    const t = (this.angle - MIN_ANGLE) / (MAX_ANGLE - MIN_ANGLE); // 0 at 30°, 1 at 60°

    // horizonY: at 30° → 0.55 * H, at 60° → 0.25 * H
    const horizonY = CANVAS_HEIGHT * (0.55 - t * 0.30);

    // rockStartY: at 30° → 0.90 * H, at 60° → 0.80 * H
    const rockStartY = CANVAS_HEIGHT * (0.90 - t * 0.10);

    const skyHeight = horizonY;
    const seaHeight = rockStartY - horizonY;
    const rockHeight = CANVAS_HEIGHT - rockStartY;

    return { horizonY, rockStartY, skyHeight, seaHeight, rockHeight };
  }

  /**
   * Convert world coordinates to screen coordinates.
   *
   * worldX: 0–100 (east–west)
   * worldY: 0–50  (0 = near fisherman, 50 = far away)
   *
   * Screen Y:
   *   worldY=0  (near) → rockStartY  (bottom of sea area)
   *   worldY=MAX_VIEW_DIST (far) → horizonY (top of sea area)
   *
   * Screen X (trapezoid perspective):
   *   At the horizon (far), the visible width is narrower.
   *   At the rock/foreground (near), the visible width is wider.
   *   We lerp between nearWidth and farWidth based on the screenY position.
   */
  worldToScreen(worldX: number, worldY: number): Vec2 {
    const { horizonY, rockStartY } = this.getRegions();

    // Clamp worldY to valid range
    const clampedY = Math.max(0, Math.min(MAX_VIEW_DIST, worldY));

    // screenY: worldY=0 → rockStartY, worldY=MAX_VIEW_DIST → horizonY
    const tY = clampedY / MAX_VIEW_DIST; // 0=near, 1=far
    const screenY = rockStartY + tY * (horizonY - rockStartY);
    // equivalently: rockStartY * (1-tY) + horizonY * tY

    // Trapezoid widths:
    //   nearWidth  = full canvas width (perspective at feet of fisherman)
    //   farWidth   = narrower strip at the horizon
    const nearWidth = CANVAS_WIDTH;
    const farWidth = CANVAS_WIDTH * 0.45; // horizon strip — wider to spread distant objects

    // Interpolate width at this screenY position
    // tY=0 (near/bottom) → nearWidth, tY=1 (far/top) → farWidth
    const widthAtY = nearWidth * (1 - tY) + farWidth * tY;

    // Center the strip horizontally
    const leftEdge = (CANVAS_WIDTH - widthAtY) / 2;

    // Apply yaw rotation: shift worldX based on distance from camera.
    // tan(yaw) * distance creates perspective parallax —
    // near objects barely shift, far objects shift significantly.
    const yawRad = this.yaw * Math.PI / 180;
    const effectiveWorldX = worldX - clampedY * Math.tan(yawRad);

    // Map effectiveWorldX [0, 100] → [leftEdge, leftEdge + widthAtY]
    const screenX = leftEdge + (effectiveWorldX / 100) * widthAtY;

    return { x: screenX, y: screenY };
  }
}
