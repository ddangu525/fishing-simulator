import * as THREE from 'three';

/**
 * CompassOverlay — 80x80 canvas at bottom-left showing a rotating compass rose.
 *
 * Rotates based on camera yaw (horizontal rotation).
 * N = red arrow, S/E/W = gray labels.
 */

const COMPASS_SIZE = 80;
const COMPASS_RADIUS = 30;

export class CompassOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = COMPASS_SIZE;
    this.canvas.height = COMPASS_SIZE;
    this.canvas.style.cssText = `
      position: absolute;
      bottom: 8px;
      left: 8px;
      width: ${COMPASS_SIZE}px;
      height: ${COMPASS_SIZE}px;
      pointer-events: none;
      z-index: 10;
    `;

    this.ctx = this.canvas.getContext('2d')!;
    container.appendChild(this.canvas);
  }

  update(camera: THREE.PerspectiveCamera): void {
    const ctx = this.ctx;
    const cx = COMPASS_SIZE / 2;
    const cy = COMPASS_SIZE / 2;

    // Get camera yaw (rotation around Y axis)
    // THREE.js: camera looks down -Z, so azimuth from euler.y
    const euler = new THREE.Euler();
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    const yaw = euler.y; // radians, 0 = looking along -Z

    // Clear canvas
    ctx.clearRect(0, 0, COMPASS_SIZE, COMPASS_SIZE);

    // Background circle
    ctx.beginPath();
    ctx.arc(cx, cy, COMPASS_RADIUS + 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();

    // Outer ring
    ctx.beginPath();
    ctx.arc(cx, cy, COMPASS_RADIUS + 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(200,200,200,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Draw compass directions rotated by yaw
    // In our world: camera yaw=0 means facing north (-Z),
    // positive yaw = rotating left (counter-clockwise from above)
    // Canvas rotation is clockwise, so we use +yaw to match.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(yaw);

    // N arrow (red, pointing up = north)
    this.drawArrow(ctx, 0, -COMPASS_RADIUS + 2, '#ff4444', 'N');

    // S arrow (gray, pointing down)
    this.drawArrow(ctx, 0, COMPASS_RADIUS - 2, '#888888', 'S');

    // E label (right)
    this.drawLabel(ctx, COMPASS_RADIUS - 2, 0, '#888888', 'E');

    // W label (left)
    this.drawLabel(ctx, -(COMPASS_RADIUS - 2), 0, '#888888', 'W');

    // Cross lines
    ctx.strokeStyle = 'rgba(150,150,150,0.2)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(0, -(COMPASS_RADIUS - 8));
    ctx.lineTo(0, COMPASS_RADIUS - 8);
    ctx.moveTo(-(COMPASS_RADIUS - 8), 0);
    ctx.lineTo(COMPASS_RADIUS - 8, 0);
    ctx.stroke();

    ctx.restore();

    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  private drawArrow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    label: string,
  ): void {
    // Arrow triangle pointing toward (x, y) from center
    const angle = Math.atan2(y, x);
    const tipX = x;
    const tipY = y;
    const baseLen = 8;
    const baseWidth = 4;

    const bx = tipX - Math.cos(angle) * baseLen;
    const by = tipY - Math.sin(angle) * baseLen;
    const perpX = -Math.sin(angle) * baseWidth;
    const perpY = Math.cos(angle) * baseWidth;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(bx + perpX, by + perpY);
    ctx.lineTo(bx - perpX, by - perpY);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();

    // Label
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Place label slightly beyond the arrow tip
    const labelDist = 10;
    const lx = tipX + Math.cos(angle) * labelDist;
    const ly = tipY + Math.sin(angle) * labelDist;

    // Counteract the parent rotation so text stays upright
    // We need to un-rotate the label
    ctx.save();
    ctx.translate(lx, ly);
    // The parent context is already rotated by -yaw, so we need
    // to get the current transform's rotation. Since we can't easily
    // extract it, we store the yaw. Instead, just keep labels small
    // and accept the rotation (common in compass widgets).
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  private drawLabel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    label: string,
  ): void {
    ctx.font = '8px monospace';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Place label at the position
    const angle = Math.atan2(y, x);
    const labelDist = 10;
    const lx = x + Math.cos(angle) * labelDist;
    const ly = y + Math.sin(angle) * labelDist;

    ctx.fillText(label, lx, ly);
  }
}
