import * as THREE from 'three';
import { WeatherClass } from '../core/types';

/**
 * Animated water surface plane. Sits at y ~= 0 (sea level) and stretches
 * over the open-water portion of the scene.
 *
 * The plane is 74m wide x 52m deep (oversized so edges aren't visible) and
 * is subdivided into 37x13 segments for per-vertex wave animation. Waves
 * respond to weather: wind speed scales amplitude, storm conditions darken
 * the water and increase opacity.
 */

// Water plane dimensions and subdivisions
const WATER_WIDTH = 74;
const WATER_DEPTH = 52;
const SEGMENTS_X = 37;
const SEGMENTS_Z = 13;

// Positioning: offset toward the sea (left/negative x in world space)
const WATER_OFFSET_X = -13;
const WATER_OFFSET_Y = 0.1; // Slightly above depth=0 to overlay terrain surface

// Material defaults
const BASE_COLOR = 0x1a6898;
const BASE_OPACITY = 0.75; // opaque enough to hide underwater terrain in normal mode
const BASE_SHININESS = 100;
const SPECULAR_COLOR = 0xaaddf8;

// Storm material overrides
const STORM_COLOR = 0x14405a;
const STORM_OPACITY = 0.85;

// Wave animation parameters
const BASE_WAVE_SPEED = 1.2;
const BASE_WAVE_AMPLITUDE = 0.15;
const WIND_AMPLITUDE_SCALE = 0.08; // Additional amplitude per m/s wind
const WAVE_HEIGHT_SCALE = 0.6;     // Additional amplitude per m wave height

export class WaterSystem {
  private mesh: THREE.Mesh;
  private material: THREE.MeshPhongMaterial;
  private geometry: THREE.PlaneGeometry;

  /** Snapshot of the initial Y positions (flat plane), used as baseline for wave displacement. */
  private basePositions: Float32Array;

  constructor(scene: THREE.Scene) {
    this.geometry = new THREE.PlaneGeometry(
      WATER_WIDTH,
      WATER_DEPTH,
      SEGMENTS_X,
      SEGMENTS_Z,
    );

    // Rotate from XY plane to horizontal XZ plane
    this.geometry.rotateX(-Math.PI / 2);

    // Store baseline vertex positions
    const posAttr = this.geometry.getAttribute('position');
    this.basePositions = new Float32Array(posAttr.array.length);
    this.basePositions.set(posAttr.array as Float32Array);

    this.material = new THREE.MeshPhongMaterial({
      color: BASE_COLOR,
      transparent: true,
      opacity: BASE_OPACITY,
      side: THREE.DoubleSide,
      flatShading: true,
      shininess: BASE_SHININESS,
      specular: new THREE.Color(SPECULAR_COLOR),
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'water-surface';
    this.mesh.position.set(WATER_OFFSET_X, WATER_OFFSET_Y, 0);

    scene.add(this.mesh);
  }

  /**
   * Animate the water surface vertices and adjust material properties based
   * on current weather conditions.
   *
   * @param time      - Wall-clock time in seconds (performance.now() / 1000)
   * @param windSpeed - Current wind speed in m/s
   * @param waveHeight - Significant wave height in meters
   * @param weatherClass - Current weather classification (optional, for color shifts)
   */
  update(
    time: number,
    windSpeed: number,
    waveHeight: number,
    weatherClass?: WeatherClass,
  ): void {
    this.animateWaves(time, windSpeed, waveHeight);
    this.updateMaterial(windSpeed, weatherClass);
  }

  // ---------------------------------------------------------------------------
  // Wave animation
  // ---------------------------------------------------------------------------

  private animateWaves(time: number, windSpeed: number, waveHeight: number): void {
    const posAttr = this.geometry.getAttribute('position');
    const count = posAttr.count;

    // Total wave amplitude: base + wind contribution + wave height contribution
    const amplitude = BASE_WAVE_AMPLITUDE
      + windSpeed * WIND_AMPLITUDE_SCALE
      + waveHeight * WAVE_HEIGHT_SCALE;

    const speed = BASE_WAVE_SPEED;

    for (let i = 0; i < count; i++) {
      const baseX = this.basePositions[i * 3];
      const baseZ = this.basePositions[i * 3 + 2];

      // Combine multiple sine waves for organic motion
      // Primary wave: travels along X (toward shore)
      const wave1 = Math.sin(baseX * 0.3 + time * speed) * amplitude * 0.6;
      // Secondary wave: cross-wave along Z
      const wave2 = Math.sin(baseZ * 0.5 + time * speed * 0.7 + 1.3) * amplitude * 0.3;
      // Tertiary ripple: high frequency detail
      const wave3 = Math.sin(baseX * 0.8 + baseZ * 0.6 + time * speed * 1.5 + 2.7) * amplitude * 0.1;

      const y = WATER_OFFSET_Y + wave1 + wave2 + wave3;
      posAttr.setY(i, y);
    }

    posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  // ---------------------------------------------------------------------------
  // Material adjustments based on weather
  // ---------------------------------------------------------------------------

  private updateMaterial(windSpeed: number, weatherClass?: WeatherClass): void {
    const isStormy = weatherClass === WeatherClass.Storm
      || weatherClass === WeatherClass.Typhoon;

    if (isStormy) {
      this.material.color.setHex(STORM_COLOR);
      this.material.opacity = STORM_OPACITY;
    } else {
      // Lerp color/opacity based on wind speed: calm (0 m/s) -> windy (15+ m/s)
      const t = Math.min(1, windSpeed / 15);
      this.material.color.setHex(BASE_COLOR).lerp(new THREE.Color(STORM_COLOR), t * 0.4);
      this.material.opacity = BASE_OPACITY + t * 0.1;
    }
  }

  /** Override opacity (e.g. for omniscient mode). */
  setOpacity(opacity: number): void {
    this.material.opacity = opacity;
  }

  /** Set the water surface Y position to match the tidal water level (±2m range). */
  setWaterLevel(level: number): void {
    this.mesh.position.y = level;
  }

  /** Remove the water mesh from the scene. */
  dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
