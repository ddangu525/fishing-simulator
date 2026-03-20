import { TerrainGrid } from '../core/terrain';
import { CellType } from '../core/types';

/**
 * Adds a reef (submerged rock mound) centered at (cx, cy) with given radius.
 * The peak depth is set at the center; edges blend back to surroundingDepth.
 */
function addReef(
  terrain: TerrainGrid,
  cx: number,
  cy: number,
  radius: number,
  peakDepth: number,
  surroundingDepth: number,
): void {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(terrain.width - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(terrain.height - 1, Math.ceil(cy + radius));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      if (dist <= radius) {
        const t = dist / radius; // 0 at center, 1 at edge
        const depth = peakDepth + (surroundingDepth - peakDepth) * t;
        // Only raise the bottom (make shallower) — don't dig deeper than surrounding
        if (depth > terrain.getDepth(x, y)) {
          terrain.setDepth(x, y, depth);
        }
      }
    }
  }
}

/**
 * Carves a channel (trench) centered at (cx, cy) with given radii.
 * Sets depth to channelDepth at center, blending outward.
 */
function addChannel(
  terrain: TerrainGrid,
  cx: number,
  cy: number,
  radiusX: number,
  radiusY: number,
  channelDepth: number,
): void {
  const x0 = Math.max(0, Math.floor(cx - radiusX));
  const x1 = Math.min(terrain.width - 1, Math.ceil(cx + radiusX));
  const y0 = Math.max(0, Math.floor(cy - radiusY));
  const y1 = Math.min(terrain.height - 1, Math.ceil(cy + radiusY));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / radiusX;
      const ny = (y - cy) / radiusY;
      const dist = Math.sqrt(nx * nx + ny * ny);
      if (dist <= 1.0) {
        const t = 1 - dist; // 1 at center, 0 at edge
        const depth = terrain.getDepth(x, y) + (channelDepth - terrain.getDepth(x, y)) * t;
        // Only deepen (more negative) than current
        if (depth < terrain.getDepth(x, y)) {
          terrain.setDepth(x, y, depth);
        }
      }
    }
  }
}

/**
 * Adds a ledge — a flat plateau at a given depth spanning a rectangular region.
 */
function addLedge(
  terrain: TerrainGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  ledgeDepth: number,
): void {
  const lx0 = Math.max(0, x0);
  const ly0 = Math.max(0, y0);
  const lx1 = Math.min(terrain.width - 1, x1);
  const ly1 = Math.min(terrain.height - 1, y1);

  for (let y = ly0; y <= ly1; y++) {
    for (let x = lx0; x <= lx1; x++) {
      terrain.setDepth(x, y, ledgeDepth);
    }
  }
}

/**
 * Builds a 1000x500 TerrainGrid representing a fishing point near Geoje Island.
 *
 * Coordinate convention:
 *   x: 0 = far left (deep open water) → 999 = right (갯바위 rock face)
 *   y: 0 = top → 499 = bottom
 *   depth: negative meters from sea surface (e.g. -15 = 15 m deep)
 *
 * Features:
 *   - Right shore (x > 700): 갯바위 solid rock above the waterline
 *   - Base depth: linear gradient from -2 m near the rock to -22 m at far left
 *   - Reef #1 at (400, 200): peak -3 m, radius 40
 *   - Reef #2 at (550, 300): peak -2 m, radius 70 (larger)
 *   - Channel #1 at (250, 100): depth -22 m
 *   - Channel #2 at (460, 350): depth -20 m
 *   - Ledge at x∈[580,660], y∈[200,300]: depth -5 m
 *   - Sand area at x∈[100,200], y∈[400,500]: CellType.Sand, depth -18 m
 */
export function createGeojeTerrain(): TerrainGrid {
  const terrain = new TerrainGrid(1000, 500);

  // ── Base depth gradient ──────────────────────────────────────────────────
  // Near rock (x=700): -2 m  →  far left (x=0): -22 m
  for (let y = 0; y < 500; y++) {
    for (let x = 0; x < 700; x++) {
      const t = x / 700; // 0 at left, 1 near rock
      const depth = -22 + 20 * t; // -22 at x=0, -2 at x=700
      terrain.setDepth(x, y, depth);
    }
  }

  // ── 갯바위 (rocky shore) — solid cells ────────────────────────────────────
  for (let y = 0; y < 500; y++) {
    for (let x = 700; x < 1000; x++) {
      terrain.setCellType(x, y, CellType.Solid);
      terrain.setDepth(x, y, 2); // above water
    }
  }

  // ── Reefs ────────────────────────────────────────────────────────────────
  // Reef #1: (400, 200), peak -3 m, radius 40
  addReef(terrain, 400, 200, 40, -3, terrain.getDepth(400, 200));

  // Reef #2: (550, 300), peak -2 m, radius 70
  addReef(terrain, 550, 300, 70, -2, terrain.getDepth(550, 300));

  // ── Channels ─────────────────────────────────────────────────────────────
  // Channel #1: centered (250, 100), depth -22 m, oval 60×30
  addChannel(terrain, 250, 100, 60, 30, -22);

  // Channel #2: centered (460, 350), depth -20 m, oval 50×25
  addChannel(terrain, 460, 350, 50, 25, -20);

  // ── Ledge ────────────────────────────────────────────────────────────────
  // x∈[580,660], y∈[200,300], depth -5 m
  addLedge(terrain, 580, 200, 660, 300, -5);

  // ── Sand area ────────────────────────────────────────────────────────────
  // x∈[100,200], y∈[400,499], CellType.Sand, depth -18 m
  for (let y = 400; y < 500; y++) {
    for (let x = 100; x <= 200; x++) {
      terrain.setCellType(x, y, CellType.Sand);
      terrain.setDepth(x, y, -18);
    }
  }

  return terrain;
}
