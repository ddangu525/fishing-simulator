import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Simulation } from '../core/simulation';
import { ViewMode, CANVAS_WIDTH, CANVAS_HEIGHT } from '../core/types';
import { TerrainBuilder } from './terrain-builder';
import { WaterSystem } from './water-system';
import { TerrainGrid } from '../core/terrain';

/**
 * Three.js-based 3D renderer for the fishing simulator.
 *
 * Renders at half resolution (400x250) and CSS-upscales to 800x500 with
 * `image-rendering: pixelated` for a chunky pixel-art aesthetic that
 * matches the existing 2D renderer style.
 *
 * Coordinate system (right-handed, Y-up):
 *   World X: [-50, +50]  (100m, mapped from grid x [0, 1000])
 *   World Y: depth/elevation (negative = underwater, positive = above)
 *   World Z: [-25, +25]  (50m, mapped from grid y [0, 500])
 *
 * Fisherman position: (23, 3, 0) — on the rock face (grid x ~730, y ~250).
 * Camera target: offset toward the sea at (FM.x - 15, -3, FM.z).
 */

// Render resolution (half of display size for pixel-art upscale)
const RENDER_WIDTH = CANVAS_WIDTH / 2;   // 400
const RENDER_HEIGHT = CANVAS_HEIGHT / 2; // 250

// Fisherman world position (on rock, slightly above water)
const FISHERMAN_POS = new THREE.Vector3(23, 3, 0);

// Camera target: offset toward the open sea from the fisherman
const CAMERA_TARGET = new THREE.Vector3(
  FISHERMAN_POS.x - 15, // 8, toward sea
  -3,                    // slightly below surface to see underwater terrain
  FISHERMAN_POS.z,       // same Z as fisherman
);

// Scene clear / fog color
const CLEAR_COLOR = 0x607898;
const FOG_NEAR = 50;
const FOG_FAR = 140;

// Light configuration
const AMBIENT_COLOR = 0x405878;
const AMBIENT_INTENSITY = 3.0;
const SUN_COLOR = 0xffeedd;
const SUN_INTENSITY = 1.5;
const FILL_COLOR = 0x4488cc;
const FILL_INTENSITY = 0.5;

// Camera
const CAMERA_FOV = 50;
const CAMERA_NEAR = 0.5;
const CAMERA_FAR = 200;

// OrbitControls limits
const MAX_POLAR_ANGLE = Math.PI * 0.48;
const MIN_DISTANCE = 5;
const MAX_DISTANCE = 120;

export class Renderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  // Sub-systems
  private terrainBuilder: TerrainBuilder;
  private waterSystem: WaterSystem;

  // Terrain tracking — rebuild only if the TerrainGrid instance changes
  private currentTerrainRef: TerrainGrid | null = null;
  private terrainGroup: THREE.Group | null = null;

  constructor(container: HTMLElement) {
    // ── Renderer ──────────────────────────────────────────────────────────
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.renderer.setSize(RENDER_WIDTH, RENDER_HEIGHT);
    this.renderer.setPixelRatio(1); // No device pixel ratio scaling
    this.renderer.setClearColor(CLEAR_COLOR);

    // Pixel-art upscale: render small, display large
    const canvas = this.renderer.domElement;
    canvas.style.width = `${CANVAS_WIDTH}px`;
    canvas.style.height = `${CANVAS_HEIGHT}px`;
    canvas.style.imageRendering = 'pixelated';
    container.appendChild(canvas);

    // ── Scene ─────────────────────────────────────────────────────────────
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(CLEAR_COLOR, FOG_NEAR, FOG_FAR);

    // ── Lights ────────────────────────────────────────────────────────────
    const ambient = new THREE.AmbientLight(AMBIENT_COLOR, AMBIENT_INTENSITY);
    this.scene.add(ambient);

    const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
    sun.position.set(30, 40, 20);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(FILL_COLOR, FILL_INTENSITY);
    fill.position.set(-20, 10, -10);
    this.scene.add(fill);

    // ── Camera ────────────────────────────────────────────────────────────
    this.camera = new THREE.PerspectiveCamera(
      CAMERA_FOV,
      RENDER_WIDTH / RENDER_HEIGHT,
      CAMERA_NEAR,
      CAMERA_FAR,
    );
    // Initial camera position: behind and above the fisherman, looking toward sea
    this.camera.position.set(
      FISHERMAN_POS.x + 10,
      12,
      FISHERMAN_POS.z + 20,
    );

    // ── OrbitControls ─────────────────────────────────────────────────────
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(CAMERA_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.maxDistance = MAX_DISTANCE;
    this.controls.maxPolarAngle = MAX_POLAR_ANGLE;
    this.controls.update();

    // ── Sub-systems ───────────────────────────────────────────────────────
    this.terrainBuilder = new TerrainBuilder();
    this.waterSystem = new WaterSystem(this.scene);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Main render call — fetches simulation state, updates sub-systems, and
   * draws the frame.
   *
   * @param sim      - Simulation instance providing terrain, weather, agents, etc.
   * @param viewMode - Current view mode (affects which overlays to draw)
   * @param time     - Wall-clock time in milliseconds (performance.now())
   */
  render(sim: Simulation, viewMode: ViewMode, time: number): void {
    const timeSec = time / 1000;
    const weather = sim.getWeather();
    const terrain = sim.getTerrain();

    // Build or rebuild terrain mesh when the terrain reference changes
    if (terrain !== this.currentTerrainRef) {
      this.rebuildTerrain(terrain);
    }

    // Update water surface animation
    this.waterSystem.update(
      timeSec,
      weather.windSpeed,
      weather.waveHeight,
      weather.weatherClass,
    );

    // Update orbit controls (damping requires per-frame update)
    this.controls.update();

    // Future sub-system updates for viewMode-specific overlays can go here:
    // e.g., omniscient fish icons, cross-section slice plane, etc.
    void viewMode;

    // Draw
    this.renderer.render(this.scene, this.camera);
  }

  /** Returns the OrbitControls instance for external input binding. */
  getControls(): OrbitControls {
    return this.controls;
  }

  /** Returns the underlying WebGLRenderer for advanced usage. */
  getWebGLRenderer(): THREE.WebGLRenderer {
    return this.renderer;
  }

  /** Returns the scene for adding external objects. */
  getScene(): THREE.Scene {
    return this.scene;
  }

  /** Returns the camera for reading/adjusting view parameters. */
  getCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  /** Clean up GPU resources. */
  dispose(): void {
    this.waterSystem.dispose(this.scene);
    if (this.terrainGroup) {
      this.scene.remove(this.terrainGroup);
      this.terrainGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
        if (obj instanceof THREE.Line) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            (obj.material as THREE.Material).dispose();
          }
        }
      });
    }
    this.controls.dispose();
    this.renderer.dispose();
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  private rebuildTerrain(terrain: TerrainGrid): void {
    // Remove old terrain group if present
    if (this.terrainGroup) {
      this.scene.remove(this.terrainGroup);
      this.terrainGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
        if (obj instanceof THREE.Line) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            (obj.material as THREE.Material).dispose();
          }
        }
      });
    }

    this.terrainGroup = this.terrainBuilder.build(terrain);
    this.scene.add(this.terrainGroup);
    this.currentTerrainRef = terrain;
  }
}
