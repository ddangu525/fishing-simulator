import * as THREE from 'three';
import { TerrainGrid } from '../core/terrain';
import { GRID_WIDTH, GRID_HEIGHT, CELL_SIZE, CellType } from '../core/types';

/**
 * World coordinate mapping:
 *   grid x [0, 1000] -> world x [-50, +50]  (centered, 100m total)
 *   grid y [0, 500]  -> world z [-25, +25]  (centered, 50m total)
 *   depth value       -> world y  (negative = below water)
 *
 * Rock (grid x >= 700) -> world x >= 20
 */

// World dimensions derived from grid
const WORLD_WIDTH = GRID_WIDTH * CELL_SIZE;   // 100m
const WORLD_DEPTH = GRID_HEIGHT * CELL_SIZE;  // 50m

// Downsampled geometry resolution
const SEGMENTS_X = 49;
const SEGMENTS_Z = 24;
const SAMPLE_STEP_X = GRID_WIDTH / SEGMENTS_X;   // ~20.4 cells per segment
const SAMPLE_STEP_Z = GRID_HEIGHT / SEGMENTS_Z;  // ~20.8 cells per segment

// Depth contour levels (meters below surface)
const CONTOUR_DEPTHS = [-5, -10, -15, -20];

// Vertex color palette (defaults, rock color overridden per location)
let COLOR_ROCK = new THREE.Color(0x7a6a50);       // earthy brown — brighter
const COLOR_SHALLOW = new THREE.Color(0x6aaa70);     // sandy green (0 to -3m) — brighter
const COLOR_MID = new THREE.Color(0x4a8898);          // blue-green (-3 to -10m) — brighter
const COLOR_DEEP = new THREE.Color(0x2a4868);         // dark blue (below -10m) — brighter
const COLOR_SAND = new THREE.Color(0xc0a870);         // sand yellow-brown — warmer
const COLOR_CONTOUR = new THREE.Color(0x90c8e8);      // pale blue line

/** Maps a grid x index [0, width) to world x [-50, +50]. */
function gridXToWorldX(gx: number): number {
  return (gx / GRID_WIDTH) * WORLD_WIDTH - WORLD_WIDTH / 2;
}

/** Maps a grid y index [0, height) to world z [-25, +25]. */
function gridYToWorldZ(gy: number): number {
  return (gy / GRID_HEIGHT) * WORLD_DEPTH - WORLD_DEPTH / 2;
}

/** Picks a vertex color based on terrain depth and cell type, with smooth blending. */
function depthToColor(depth: number, isSand: boolean): THREE.Color {
  if (depth > 0) {
    // Rock: brighter at peaks, slight hue variation
    const heightVar = Math.min(1, depth / 5) * 0.12;
    const hueVar = Math.sin(depth * 2.5) * 0.02; // subtle warm/cool shift
    return COLOR_ROCK.clone().offsetHSL(hueVar, 0, heightVar);
  }
  if (isSand) {
    // Sand gets slightly darker with depth
    const darken = Math.min(1, Math.abs(depth) / 20) * 0.2;
    return COLOR_SAND.clone().offsetHSL(0, 0, -darken);
  }
  // Smooth depth gradient instead of hard bands
  const d = Math.abs(depth);
  if (d < 3) {
    const t = d / 3;
    return COLOR_SHALLOW.clone().lerp(COLOR_MID, t);
  }
  if (d < 10) {
    const t = (d - 3) / 7;
    return COLOR_MID.clone().lerp(COLOR_DEEP, t);
  }
  // Very deep: slightly darker
  const extraDark = Math.min(1, (d - 10) / 20) * 0.1;
  return COLOR_DEEP.clone().offsetHSL(0, 0, -extraDark);
}

/**
 * Builds the 3D terrain mesh and depth contour lines from a TerrainGrid.
 *
 * The geometry is a PlaneGeometry(100, 50) subdivided into SEGMENTS_X x SEGMENTS_Z
 * quads, with vertex Y positions driven by the terrain depth values (quantized to
 * 1m steps for a chunky/pixel aesthetic). Vertex colors encode depth zones.
 */
export class TerrainBuilder {
  /**
   * Build a THREE.Group containing:
   *   - A terrain mesh (MeshLambertMaterial, vertexColors, flatShading)
   *   - Depth contour lines at -5m, -10m, -15m, -20m
   */
  build(terrain: TerrainGrid, rockColor?: number): THREE.Group {
    if (rockColor !== undefined) {
      COLOR_ROCK = new THREE.Color(rockColor);
    }
    const group = new THREE.Group();
    group.name = 'terrain';

    const mesh = this.buildMesh(terrain);
    group.add(mesh);

    const contours = this.buildContourLines(terrain);
    for (const line of contours) {
      group.add(line);
    }

    return group;
  }

  // ---------------------------------------------------------------------------
  // Terrain mesh
  // ---------------------------------------------------------------------------

  private buildMesh(terrain: TerrainGrid): THREE.Mesh {
    const geom = new THREE.PlaneGeometry(
      WORLD_WIDTH,
      WORLD_DEPTH,
      SEGMENTS_X,
      SEGMENTS_Z,
    );

    // PlaneGeometry lies in the XY plane facing +Z by default.
    // Rotate it to be horizontal (XZ plane, facing +Y up).
    geom.rotateX(-Math.PI / 2);

    const posAttr = geom.getAttribute('position');
    const vertexCount = posAttr.count;

    // Prepare vertex color buffer
    const colors = new Float32Array(vertexCount * 3);

    for (let i = 0; i < vertexCount; i++) {
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i);

      // Map world coordinates back to grid indices for sampling
      const gx = Math.round(((wx + WORLD_WIDTH / 2) / WORLD_WIDTH) * GRID_WIDTH);
      const gz = Math.round(((wz + WORLD_DEPTH / 2) / WORLD_DEPTH) * GRID_HEIGHT);

      // Clamp to grid bounds
      const clampedGx = Math.max(0, Math.min(GRID_WIDTH - 1, gx));
      const clampedGz = Math.max(0, Math.min(GRID_HEIGHT - 1, gz));

      // Read depth and quantize to 1m steps for a chunky look
      const rawDepth = terrain.getDepth(clampedGx, clampedGz);
      const quantizedDepth = Math.round(rawDepth);

      // Set vertex Y to the quantized depth
      posAttr.setY(i, quantizedDepth);

      // Assign vertex color based on depth and cell type
      const isSand = terrain.getCellType(clampedGx, clampedGz) === CellType.Sand;
      const color = depthToColor(rawDepth, isSand);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geom, material);
    mesh.name = 'terrain-mesh';
    mesh.receiveShadow = true;

    return mesh;
  }

  // ---------------------------------------------------------------------------
  // Depth contour lines
  // ---------------------------------------------------------------------------

  /**
   * Traces contour lines at the given depth levels using marching squares on the
   * terrain grid (downsampled by SAMPLE_STEP_X / SAMPLE_STEP_Z).
   */
  private buildContourLines(terrain: TerrainGrid): THREE.Line[] {
    const lines: THREE.Line[] = [];

    for (const level of CONTOUR_DEPTHS) {
      const points = this.traceContour(terrain, level);
      if (points.length < 2) continue;

      const geom = new THREE.BufferGeometry().setFromPoints(points);
      const mat = new THREE.LineBasicMaterial({
        color: COLOR_CONTOUR,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      });

      const line = new THREE.Line(geom, mat);
      line.name = `contour-${Math.abs(level)}m`;
      // Raise slightly above terrain to avoid z-fighting
      line.position.y = 0.05;
      lines.push(line);
    }

    return lines;
  }

  /**
   * Simple contour tracer: walks each cell edge looking for the depth crossing.
   * Produces an unordered set of short segments. For a pixel-art aesthetic this
   * "noisy" approach is acceptable — the lines don't need to be perfectly
   * connected curves.
   */
  private traceContour(terrain: TerrainGrid, level: number): THREE.Vector3[] {
    const points: THREE.Vector3[] = [];
    const stepX = Math.round(SAMPLE_STEP_X);
    const stepZ = Math.round(SAMPLE_STEP_Z);

    for (let gz = 0; gz < GRID_HEIGHT - stepZ; gz += stepZ) {
      for (let gx = 0; gx < GRID_WIDTH - stepX; gx += stepX) {
        const d00 = terrain.getDepth(gx, gz);
        const d10 = terrain.getDepth(gx + stepX, gz);
        const d01 = terrain.getDepth(gx, gz + stepZ);

        // Check horizontal edge (gx -> gx+stepX at gz)
        if ((d00 - level) * (d10 - level) < 0) {
          const t = (level - d00) / (d10 - d00);
          const crossGx = gx + t * stepX;
          points.push(new THREE.Vector3(
            gridXToWorldX(crossGx),
            level + 0.1,
            gridYToWorldZ(gz),
          ));
        }

        // Check vertical edge (gz -> gz+stepZ at gx)
        if ((d00 - level) * (d01 - level) < 0) {
          const t = (level - d00) / (d01 - d00);
          const crossGz = gz + t * stepZ;
          points.push(new THREE.Vector3(
            gridXToWorldX(gx),
            level + 0.1,
            gridYToWorldZ(crossGz),
          ));
        }
      }
    }

    return points;
  }
}
