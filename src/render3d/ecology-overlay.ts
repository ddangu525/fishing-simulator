import * as THREE from 'three';
import { GRID_WIDTH, GRID_HEIGHT, CELL_SIZE, PLANKTON_GRID_WIDTH, PLANKTON_GRID_HEIGHT } from '../core/types';

/**
 * EcologyOverlay — visualizes seaweed and plankton in omniscient mode.
 *
 * Seaweed: green vertical strips on terrain near rock edges.
 * Plankton: small yellow-green particles floating in water column.
 */

const SEAWEED_SAMPLE_STEP = 40; // sample every N grid cells
const PLANKTON_SAMPLE_STEP = 8;  // sample every N plankton cells
const MAX_SEAWEED_MESHES = 200;
const MAX_PLANKTON_POINTS = 300;

export class EcologyOverlay {
  private seaweedGroup: THREE.Group;
  private planktonPoints: THREE.Points;
  private planktonPositions: Float32Array;
  private visible = false;

  constructor(scene: THREE.Scene) {

    // Seaweed: instanced green strips
    this.seaweedGroup = new THREE.Group();
    this.seaweedGroup.name = 'seaweed-overlay';
    this.seaweedGroup.visible = false;
    scene.add(this.seaweedGroup);

    // Plankton: particle system
    this.planktonPositions = new Float32Array(MAX_PLANKTON_POINTS * 3);
    const planktonGeom = new THREE.BufferGeometry();
    planktonGeom.setAttribute('position', new THREE.BufferAttribute(this.planktonPositions, 3));
    planktonGeom.setDrawRange(0, 0);

    const planktonMat = new THREE.PointsMaterial({
      color: 0xaacc44,
      size: 0.4,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      fog: false,
    });
    this.planktonPoints = new THREE.Points(planktonGeom, planktonMat);
    this.planktonPoints.name = 'plankton-overlay';
    this.planktonPoints.visible = false;
    scene.add(this.planktonPoints);
  }

  /**
   * Rebuild seaweed meshes from density data.
   * Called infrequently (e.g. every 120 frames).
   */
  updateSeaweed(getSeaweedDensity: (x: number, y: number) => number): void {
    // Clear old
    while (this.seaweedGroup.children.length > 0) {
      this.seaweedGroup.remove(this.seaweedGroup.children[0]);
    }

    const mat = new THREE.MeshBasicMaterial({
      color: 0x228833,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    let count = 0;
    for (let gy = 0; gy < GRID_HEIGHT && count < MAX_SEAWEED_MESHES; gy += SEAWEED_SAMPLE_STEP) {
      for (let gx = 0; gx < GRID_WIDTH && count < MAX_SEAWEED_MESHES; gx += SEAWEED_SAMPLE_STEP) {
        const density = getSeaweedDensity(gx, gy);
        if (density < 0.15) continue;

        // Convert grid → world
        const wx = (gx / GRID_WIDTH) * (GRID_WIDTH * CELL_SIZE) - (GRID_WIDTH * CELL_SIZE) / 2;
        const wz = (gy / GRID_HEIGHT) * (GRID_HEIGHT * CELL_SIZE) - (GRID_HEIGHT * CELL_SIZE) / 2;
        const height = density * 3; // taller seaweed = higher density

        const geom = new THREE.PlaneGeometry(0.3, height);
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.set(wx, -1 + height / 2, wz);
        // Random rotation for natural look
        mesh.rotation.y = Math.random() * Math.PI;
        this.seaweedGroup.add(mesh);
        count++;
      }
    }
  }

  /**
   * Update plankton particle positions from plankton grid data.
   */
  updatePlankton(planktonGrid: Float32Array, waterLevel: number): void {
    let count = 0;
    const pw = PLANKTON_GRID_WIDTH;
    const ph = PLANKTON_GRID_HEIGHT;
    const worldW = GRID_WIDTH * CELL_SIZE;
    const worldD = GRID_HEIGHT * CELL_SIZE;

    for (let py = 0; py < ph && count < MAX_PLANKTON_POINTS; py += PLANKTON_SAMPLE_STEP) {
      for (let px = 0; px < pw && count < MAX_PLANKTON_POINTS; px += PLANKTON_SAMPLE_STEP) {
        const val = planktonGrid[py * pw + px];
        if (val < 0.03) continue;

        const wx = (px / pw) * worldW - worldW / 2;
        const wz = (py / ph) * worldD - worldD / 2;
        // Float between seabed and surface, proportional to density
        const wy = waterLevel - 1 - Math.random() * 5;

        this.planktonPositions[count * 3] = wx + (Math.random() - 0.5) * 2;
        this.planktonPositions[count * 3 + 1] = wy;
        this.planktonPositions[count * 3 + 2] = wz + (Math.random() - 0.5) * 2;
        count++;
      }
    }

    const geom = this.planktonPoints.geometry;
    geom.setDrawRange(0, count);
    (geom.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    // Gentle drift animation
    this.planktonPoints.position.y = Math.sin(Date.now() * 0.001) * 0.2;
  }

  setVisible(v: boolean): void {
    if (v === this.visible) return;
    this.visible = v;
    this.seaweedGroup.visible = v;
    this.planktonPoints.visible = v;
  }
}
