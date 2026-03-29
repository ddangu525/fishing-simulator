import { TerrainGrid } from './terrain';
import { CellType } from './types';

const SEAWEED_K = 0.8;        // carrying capacity
const SEAWEED_R = 0.01;       // logistic growth rate (per second)
const SEAWEED_MIN = 0.01;     // minimum density to keep alive

const PRODUCTION_RATE = 0.002; // plankton produced per seaweed unit per second
const DECAY_RATE = 0.001;      // plankton decay per second

export class EcologySystem {
  private terrain: TerrainGrid;
  private seaweedTempMult = 1.0;
  private terrainWidth: number;
  private terrainHeight: number;
  private planktonWidth: number;
  private planktonHeight: number;

  private seaweed: Float32Array;
  private plankton: Float32Array;

  constructor(terrain: TerrainGrid, planktonWidth: number, planktonHeight: number) {
    this.terrain = terrain;
    this.terrainWidth = terrain.width;
    this.terrainHeight = terrain.height;
    this.planktonWidth = planktonWidth;
    this.planktonHeight = planktonHeight;

    const terrainSize = this.terrainWidth * this.terrainHeight;
    this.seaweed = new Float32Array(terrainSize);
    this.plankton = new Float32Array(planktonWidth * planktonHeight);

    this.initSeaweed();
    // plankton starts at 0 (Float32Array default)
  }

  private initSeaweed(): void {
    const w = this.terrainWidth;
    const h = this.terrainHeight;
    const dx = [0, 1, 0, -1];
    const dy = [-1, 0, 1, 0];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (this.terrain.getCellType(x, y) === CellType.Solid) {
          // Solid cells: 0.3–0.7
          this.seaweed[idx] = 0.3 + Math.random() * 0.4;
        } else {
          // Check if adjacent to a solid cell
          let adjacentToSolid = false;
          for (let d = 0; d < 4; d++) {
            const nx = x + dx[d];
            const ny = y + dy[d];
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              if (this.terrain.getCellType(nx, ny) === CellType.Solid) {
                adjacentToSolid = true;
                break;
              }
            }
          }
          if (adjacentToSolid) {
            // Adjacent fluid cells: 0.1–0.3
            this.seaweed[idx] = 0.1 + Math.random() * 0.2;
          }
          // else remains 0
        }
      }
    }
  }

  update(dt: number, _waterTemp: number, vx: Float32Array, vy: Float32Array): void {
    this.updateSeaweed(dt);
    this.produceFromSeaweed(dt);
    this.advectPlankton(dt, vx, vy);
    this.decayPlankton(dt);
  }

  /** Set temperature multiplier for seaweed growth (0 = winter dormancy, 1 = full growth). */
  setSeaweedTempMultiplier(mult: number): void {
    this.seaweedTempMult = Math.max(0, Math.min(1, mult));
  }

  private updateSeaweed(dt: number): void {
    const size = this.terrainWidth * this.terrainHeight;
    for (let i = 0; i < size; i++) {
      const s = this.seaweed[i];
      if (s <= 0) continue;
      // Logistic growth: dS/dt = r * mult * S * (1 - S/K)
      const ds = SEAWEED_R * this.seaweedTempMult * s * (1 - s / SEAWEED_K) * dt;
      let newS = s + ds;
      if (newS < SEAWEED_MIN) newS = SEAWEED_MIN;
      if (newS > SEAWEED_K) newS = SEAWEED_K;
      this.seaweed[i] = newS;
    }
  }

  private produceFromSeaweed(dt: number): void {
    const tw = this.terrainWidth;
    const th = this.terrainHeight;
    const pw = this.planktonWidth;
    const ph = this.planktonHeight;

    for (let ty = 0; ty < th; ty++) {
      for (let tx = 0; tx < tw; tx++) {
        const sw = this.seaweed[ty * tw + tx];
        if (sw <= 0) continue;

        // Map terrain cell to plankton grid (nearest-neighbor)
        const px = Math.floor((tx / tw) * pw);
        const py = Math.floor((ty / th) * ph);
        const pi = py * pw + px;
        this.plankton[pi] = Math.min(1.0, this.plankton[pi] + sw * PRODUCTION_RATE * dt);
      }
    }
  }

  private advectPlankton(dt: number, vx: Float32Array, vy: Float32Array): void {
    const pw = this.planktonWidth;
    const ph = this.planktonHeight;
    const next = new Float32Array(pw * ph);

    // Scale velocity from world units to plankton-grid-cell units.
    // The plankton grid spans the same domain as the terrain grid, so
    // velocities (in terrain cells/s) are used directly as plankton cells/s.
    // An additional scale factor converts typical ocean velocity magnitudes
    // (e.g. 0.01 m/s) into visible grid displacement.
    const ADVECT_SCALE = 20.0;

    for (let py = 0; py < ph; py++) {
      for (let px = 0; px < pw; px++) {
        // Semi-Lagrangian: backtrace position
        const i = py * pw + px;
        const u = vx[i] * ADVECT_SCALE;
        const v = vy[i] * ADVECT_SCALE;

        const srcX = px - u * dt;
        const srcY = py - v * dt;

        // Bilinear interpolation from clamped source
        const x0 = Math.max(0, Math.min(pw - 1, Math.floor(srcX)));
        const y0 = Math.max(0, Math.min(ph - 1, Math.floor(srcY)));
        const x1 = Math.min(pw - 1, x0 + 1);
        const y1 = Math.min(ph - 1, y0 + 1);

        const fx = srcX - Math.floor(srcX);
        const fy = srcY - Math.floor(srcY);
        const sx = Math.max(0, Math.min(1, fx));
        const sy = Math.max(0, Math.min(1, fy));

        const v00 = this.plankton[y0 * pw + x0];
        const v10 = this.plankton[y0 * pw + x1];
        const v01 = this.plankton[y1 * pw + x0];
        const v11 = this.plankton[y1 * pw + x1];

        next[i] = (v00 * (1 - sx) + v10 * sx) * (1 - sy) +
                  (v01 * (1 - sx) + v11 * sx) * sy;
      }
    }

    this.plankton = next;
  }

  private decayPlankton(dt: number): void {
    const size = this.planktonWidth * this.planktonHeight;
    for (let i = 0; i < size; i++) {
      this.plankton[i] = Math.max(0, this.plankton[i] - DECAY_RATE * dt);
    }
  }

  // --- Public accessors ---

  getSeaweedDensity(x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.terrainWidth - 1, Math.floor(x)));
    const cy = Math.max(0, Math.min(this.terrainHeight - 1, Math.floor(y)));
    return this.seaweed[cy * this.terrainWidth + cx];
  }

  getPlanktonGrid(): Float32Array {
    return this.plankton;
  }

  getPlanktonAt(px: number, py: number): number {
    const cx = Math.max(0, Math.min(this.planktonWidth - 1, Math.floor(px)));
    const cy = Math.max(0, Math.min(this.planktonHeight - 1, Math.floor(py)));
    return this.plankton[cy * this.planktonWidth + cx];
  }

  setPlanktonAt(px: number, py: number, value: number): void {
    const cx = Math.max(0, Math.min(this.planktonWidth - 1, Math.floor(px)));
    const cy = Math.max(0, Math.min(this.planktonHeight - 1, Math.floor(py)));
    this.plankton[cy * this.planktonWidth + cx] = Math.max(0, Math.min(1, value));
  }
}
