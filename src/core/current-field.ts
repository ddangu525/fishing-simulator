import { TerrainGrid } from './terrain';

const COEFF_SAMPLE_RADIUS = 8;
const CHANNEL_BOOST = 1.8;
const REEF_DAMPEN = 0.4;
const BASE_CURRENT_SCALE = 10;

export class CurrentField {
  private vx: Float32Array;
  private vz: Float32Array;
  private terrainCoeff: Float32Array;
  private readonly gridW: number;
  private readonly gridH: number;
  private readonly floodDir: number;

  constructor(terrain: TerrainGrid, floodDirection: number, gridWidth: number, gridHeight: number) {
    this.gridW = gridWidth;
    this.gridH = gridHeight;
    this.floodDir = floodDirection;
    const size = gridWidth * gridHeight;
    this.vx = new Float32Array(size);
    this.vz = new Float32Array(size);
    this.terrainCoeff = this.precomputeTerrainCoeff(terrain);
  }

  update(tidalRate: number, direction: 'rising' | 'falling'): void {
    const magnitude = Math.abs(tidalRate) * BASE_CURRENT_SCALE;
    const angle = direction === 'rising' ? this.floodDir : this.floodDir + Math.PI;
    const baseDx = Math.sin(angle) * magnitude;
    const baseDz = -Math.cos(angle) * magnitude;
    const size = this.gridW * this.gridH;
    for (let i = 0; i < size; i++) {
      const coeff = this.terrainCoeff[i];
      this.vx[i] = baseDx * coeff;
      this.vz[i] = baseDz * coeff;
    }
  }

  getVector(gridX: number, gridZ: number): { vx: number; vz: number } {
    const cx = Math.max(0, Math.min(this.gridW - 1, Math.floor(gridX)));
    const cz = Math.max(0, Math.min(this.gridH - 1, Math.floor(gridZ)));
    const idx = cz * this.gridW + cx;
    return { vx: this.vx[idx], vz: this.vz[idx] };
  }

  getVelocityArrays(): { vx: Float32Array; vz: Float32Array } {
    return { vx: this.vx, vz: this.vz };
  }

  private precomputeTerrainCoeff(terrain: TerrainGrid): Float32Array {
    const w = this.gridW;
    const h = this.gridH;
    const scaleX = terrain.width / w;
    const scaleZ = terrain.height / h;
    const coeff = new Float32Array(w * h).fill(1.0);

    // Shallow threshold: a neighbor is considered "wall-like" if significantly
    // shallower than the cell being evaluated (or above water).
    const WALL_DEPTH_THRESHOLD = -8; // shallower than this = potential wall

    for (let gz = 0; gz < h; gz++) {
      for (let gx = 0; gx < w; gx++) {
        const tx = Math.min(terrain.width - 1, Math.floor(gx * scaleX));
        const tz = Math.min(terrain.height - 1, Math.floor(gz * scaleZ));
        const depth = terrain.getDepth(tx, tz);

        if (depth >= 0) { coeff[gz * w + gx] = 0; continue; }

        // --- Venturi (narrow channel) detection ---
        // Check both lateral directions (perpendicular to main flow).
        // If walls are found on BOTH sides within the sample radius, it's a channel.
        let wallLeft = false;
        let wallRight = false;
        let hasUpstreamReef = false;

        for (let r = 1; r <= COEFF_SAMPLE_RADIUS; r++) {
          // Lateral scan: dx direction (perpendicular to flow aligned with Z)
          const nxLeft = Math.min(terrain.width - 1, Math.max(0, tx - r));
          const nxRight = Math.min(terrain.width - 1, Math.max(0, tx + r));

          // Check at current Z and a couple rows around it for robustness
          for (let dz = -2; dz <= 2; dz++) {
            const nz = Math.min(terrain.height - 1, Math.max(0, tz + dz));
            const dLeft = terrain.getDepth(nxLeft, nz);
            const dRight = terrain.getDepth(nxRight, nz);
            if (dLeft > WALL_DEPTH_THRESHOLD) wallLeft = true;
            if (dRight > WALL_DEPTH_THRESHOLD) wallRight = true;
          }

          // Upstream reef detection (shallow cell behind current position in X)
          const nxUpstream = Math.min(terrain.width - 1, Math.max(0, tx - r));
          const dUpstream = terrain.getDepth(nxUpstream, tz);
          if (dUpstream > -5) hasUpstreamReef = true;
        }

        if (wallLeft && wallRight && depth < -8) {
          coeff[gz * w + gx] = CHANNEL_BOOST;
          continue;
        }
        if (hasUpstreamReef && !wallRight) {
          coeff[gz * w + gx] = REEF_DAMPEN;
        }
      }
    }
    return coeff;
  }
}
