/**
 * D2Q9 Lattice Boltzmann Method kernel
 *
 * Discrete velocities (D2Q9):
 *   index:  0   1   2   3   4   5   6   7   8
 *   cx:     0   1   0  -1   0   1  -1  -1   1
 *   cy:     0   0   1   0  -1   1   1  -1  -1
 */

const CX = [0, 1, 0, -1, 0, 1, -1, -1, 1];
const CY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
const W = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];
const OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6];

const TAU = 0.8;
const OMEGA = 1.0 / TAU;
const ONE_MINUS_OMEGA = 1.0 - OMEGA;
const VELOCITY_CLAMP = 0.3;

/**
 * Compute the equilibrium distribution function f_eq for a given
 * velocity component (cx, cy) and macroscopic (rho, ux, uy).
 */
function feq(w: number, cx: number, cy: number, rho: number, ux: number, uy: number): number {
  const cu = cx * ux + cy * uy;
  const u2 = ux * ux + uy * uy;
  return w * rho * (1.0 + 3.0 * cu + 4.5 * cu * cu - 1.5 * u2);
}

export class LBMKernel {
  readonly width: number;
  readonly height: number;

  /** Distribution functions (current timestep) */
  private f: Float32Array;
  /** Distribution functions (next timestep, used as write buffer) */
  private fNew: Float32Array;
  /** Terrain flags: 0 = fluid, 1 = solid */
  private terrain: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const size = width * height * 9;
    this.f = new Float32Array(size);
    this.fNew = new Float32Array(size);
    this.terrain = new Uint8Array(width * height);
    this.initEquilibrium(0, 0);
  }

  /**
   * Initialise all fluid cells to equilibrium at rest (or given velocity).
   */
  initEquilibrium(ux: number, uy: number): void {
    const { width, height, f, terrain } = this;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = y * width + x;
        if (terrain[cell] !== 0) continue;
        for (let q = 0; q < 9; q++) {
          f[cell * 9 + q] = feq(W[q], CX[q], CY[q], 1.0, ux, uy);
        }
      }
    }
  }

  /** Replace terrain flags (1 = solid). */
  setTerrain(flags: Uint8Array): void {
    this.terrain.set(flags);
    // Re-zero distribution on solid cells
    const { f } = this;
    for (let cell = 0; cell < flags.length; cell++) {
      if (flags[cell] !== 0) {
        for (let q = 0; q < 9; q++) f[cell * 9 + q] = 0;
      }
    }
  }

  /**
   * Advance the simulation by n steps.
   * @param n     Number of LBM steps
   * @param force External body force {fx, fy}
   */
  step(n: number, force: { fx: number; fy: number }): void {
    for (let i = 0; i < n; i++) {
      this.collideAndStream(force);
    }
  }

  /**
   * Single LBM step: BGK collision → streaming → bounce-back → NaN guard.
   */
  private collideAndStream(force: { fx: number; fy: number }): void {
    const { width, height, f, fNew, terrain } = this;
    const N = width * height;

    // --- Collision (BGK) + store to fNew via streaming ---
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = y * width + x;

        if (terrain[cell] !== 0) {
          // Bounce-back: reverse all populations
          for (let q = 0; q < 9; q++) {
            const nx = x + CX[q];
            const ny = y + CY[q];
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
            const neighborCell = ny * width + nx;
            if (terrain[neighborCell] === 0) {
              // Fluid neighbour gets the bounce-back contribution
              fNew[neighborCell * 9 + OPP[q]] += f[cell * 9 + q];
            }
          }
          continue;
        }

        // Macroscopic quantities
        let rho = 0;
        let ux = 0;
        let uy = 0;
        for (let q = 0; q < 9; q++) {
          const fq = f[cell * 9 + q];
          rho += fq;
          ux += CX[q] * fq;
          uy += CY[q] * fq;
        }

        // Guard against degenerate density
        if (!isFinite(rho) || rho < 1e-10) {
          // Reset to equilibrium at rest
          for (let q = 0; q < 9; q++) {
            f[cell * 9 + q] = W[q];
            fNew[cell * 9 + q] = W[q];
          }
          continue;
        }

        ux /= rho;
        uy /= rho;

        // Apply external body force (Guo forcing simplified)
        ux += force.fx / rho;
        uy += force.fy / rho;

        // Clamp velocity for numerical stability
        const speed = Math.sqrt(ux * ux + uy * uy);
        if (speed > VELOCITY_CLAMP) {
          const scale = VELOCITY_CLAMP / speed;
          ux *= scale;
          uy *= scale;
        }

        // BGK collision + streaming
        for (let q = 0; q < 9; q++) {
          const fPost = ONE_MINUS_OMEGA * f[cell * 9 + q] + OMEGA * feq(W[q], CX[q], CY[q], rho, ux, uy);

          // Stream: push to neighbour (periodic boundaries)
          const nx = ((x + CX[q]) + width) % width;
          const ny = ((y + CY[q]) + height) % height;
          const neighborCell = ny * width + nx;

          // Only stream into fluid cells; solid cells handle bounce-back above
          if (terrain[neighborCell] === 0) {
            fNew[neighborCell * 9 + q] = fPost;
          }
          // (Solid neighbours are handled via the bounce-back branch)
        }
      }
    }

    // Enforce zero velocity on solid cells
    for (let cell = 0; cell < N; cell++) {
      if (terrain[cell] !== 0) {
        for (let q = 0; q < 9; q++) fNew[cell * 9 + q] = 0;
      }
    }

    // NaN sweep over fluid cells
    for (let cell = 0; cell < N; cell++) {
      if (terrain[cell] !== 0) continue;
      for (let q = 0; q < 9; q++) {
        if (!isFinite(fNew[cell * 9 + q])) {
          // Reset this cell to equilibrium at rest
          for (let qq = 0; qq < 9; qq++) fNew[cell * 9 + qq] = W[qq];
          break;
        }
      }
    }

    // Swap buffers
    const tmp = this.f;
    this.f = this.fNew;
    this.fNew = tmp;

    // Clear the (now old) write buffer for the next step
    this.fNew.fill(0);
  }

  /**
   * Extract macroscopic velocity from the current distribution.
   * Solid cells are guaranteed to have zero velocity.
   */
  getVelocityField(): { vx: Float32Array; vy: Float32Array } {
    const { width, height, f, terrain } = this;
    const N = width * height;
    const vx = new Float32Array(N);
    const vy = new Float32Array(N);

    for (let cell = 0; cell < N; cell++) {
      if (terrain[cell] !== 0) continue; // remains 0

      let rho = 0;
      let mx = 0;
      let my = 0;
      for (let q = 0; q < 9; q++) {
        const fq = f[cell * 9 + q];
        rho += fq;
        mx += CX[q] * fq;
        my += CY[q] * fq;
      }
      if (rho > 1e-10) {
        vx[cell] = mx / rho;
        vy[cell] = my / rho;
      }
    }

    return { vx, vy };
  }
}
