import * as THREE from 'three';

/**
 * SkySystem — Sun, clouds, and day/night cycle for the 3D renderer.
 *
 * Sun arc: rises east (-z) at 06:00, peaks at 12:00 (y=50), sets west (+z) at 18:00.
 * Clouds: 8 groups of 2-4 box blobs that drift and wrap around edges.
 * Sky color: night -> dawn -> day -> dusk -> night cycle.
 * Weather-responsive: cloudy/rainy/storm alter cloud density, opacity, and sky brightness.
 */

// Sky color palette (hex)
const COLOR_NIGHT = 0x0a1020;
const COLOR_DAWN = 0x553322;
const COLOR_DAY = 0x4488cc;
const COLOR_DUSK = 0x553322;

// Sun arc parameters
const SUN_RADIUS = 50;
const SUN_RISE_HOUR = 6;
const SUN_SET_HOUR = 18;

// Cloud parameters
const NUM_CLOUD_GROUPS = 8;
const CLOUD_SPREAD_X = 120; // world units extent for cloud placement
const CLOUD_SPREAD_Z = 80;
const CLOUD_BASE_Y = 35;    // base altitude of clouds

interface CloudGroup {
  blobs: THREE.Mesh[];
  baseX: number;
  baseZ: number;
  driftSpeed: number;
}

// Seeded pseudo-random for deterministic cloud placement
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return s / 2147483647;
  };
}

export class SkySystem {
  private scene: THREE.Scene;

  // Sun
  private sunMesh: THREE.Mesh;
  private sunGlowMesh: THREE.Mesh;
  private sunLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;

  // Clouds
  private cloudGroups: CloudGroup[] = [];
  private cloudContainer: THREE.Group;

  // Internal time tracking for cloud drift
  private accumulatedDrift = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // --- Sun ---
    const sunGeom = new THREE.SphereGeometry(5, 8, 6);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xffee88,
      fog: false,
    });
    this.sunMesh = new THREE.Mesh(sunGeom, sunMat);
    this.sunMesh.name = 'sun';
    scene.add(this.sunMesh);

    // Sun glow: larger transparent sphere
    const glowGeom = new THREE.SphereGeometry(12, 12, 8);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xffdd66,
      transparent: true,
      opacity: 0.25,
      fog: false,
      depthWrite: false,
    });
    this.sunGlowMesh = new THREE.Mesh(glowGeom, glowMat);
    this.sunGlowMesh.name = 'sun-glow';
    scene.add(this.sunGlowMesh);

    // --- Lights ---
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.0);
    this.sunLight.name = 'sun-light';
    scene.add(this.sunLight);

    this.ambientLight = new THREE.AmbientLight(0x404060, 0.4);
    this.ambientLight.name = 'ambient-light';
    scene.add(this.ambientLight);

    // --- Clouds ---
    this.cloudContainer = new THREE.Group();
    this.cloudContainer.name = 'clouds';
    scene.add(this.cloudContainer);

    this.initClouds();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  update(hour: number, weatherClass: string, windSpeed: number): void {
    this.updateSun(hour);
    this.updateLighting(hour, weatherClass);
    this.updateSkyColor(hour, weatherClass);
    this.updateClouds(hour, weatherClass, windSpeed);
  }

  getSkyColor(hour: number): number {
    return this.computeSkyColor(hour);
  }

  getSunIntensity(hour: number): number {
    const elevation = this.computeSunElevation(hour);
    if (elevation <= 0) return 0;
    return Math.min(1.0, elevation * 1.5);
  }

  getAmbientIntensity(hour: number): number {
    if (hour < 5 || hour >= 20) return 0.15;
    if (hour < 7) return 0.15 + ((hour - 5) / 2) * 0.25;
    if (hour < 17) return 0.4;
    if (hour < 20) return 0.4 - ((hour - 17) / 3) * 0.25;
    return 0.15;
  }

  // ---------------------------------------------------------------------------
  // Sun position and arc
  // ---------------------------------------------------------------------------

  private updateSun(hour: number): void {
    const pos = this.computeSunPosition(hour);
    this.sunMesh.position.copy(pos);
    this.sunGlowMesh.position.copy(pos);
    this.sunLight.position.copy(pos);

    // Sun visibility: only visible between rise and set
    const visible = hour >= SUN_RISE_HOUR && hour <= SUN_SET_HOUR;
    this.sunMesh.visible = visible;
    this.sunGlowMesh.visible = visible;

    // Sun color: orange near horizon, yellow otherwise
    const elevation = this.computeSunElevation(hour);
    const sunColor = elevation < 0.3 ? 0xff8844 : 0xffee88;
    (this.sunMesh.material as THREE.MeshBasicMaterial).color.setHex(sunColor);

    // Glow opacity: stronger when sun is low
    const glowMat = this.sunGlowMesh.material as THREE.MeshBasicMaterial;
    glowMat.color.setHex(elevation < 0.3 ? 0xff6633 : 0xffdd66);
    glowMat.opacity = visible ? (elevation < 0.3 ? 0.4 : 0.25) : 0;
  }

  private computeSunPosition(hour: number): THREE.Vector3 {
    // Sun arc: rises from -z (east) at 06:00, peaks y=50 at 12:00, sets +z (west) at 18:00
    const progress = (hour - SUN_RISE_HOUR) / (SUN_SET_HOUR - SUN_RISE_HOUR); // 0 at 6, 1 at 18
    const clampedProgress = Math.max(0, Math.min(1, progress));

    // Angle along the arc: 0 -> PI (east to west)
    const arcAngle = clampedProgress * Math.PI;

    const x = 0; // sun travels in the z-y plane
    const y = Math.sin(arcAngle) * SUN_RADIUS; // peaks at 50 at noon
    const z = -Math.cos(arcAngle) * SUN_RADIUS; // -z (east) to +z (west)

    return new THREE.Vector3(x, Math.max(-10, y), z);
  }

  private computeSunElevation(hour: number): number {
    // Returns 0-1 normalized elevation (0=horizon, 1=zenith)
    const progress = (hour - SUN_RISE_HOUR) / (SUN_SET_HOUR - SUN_RISE_HOUR);
    if (progress < 0 || progress > 1) return 0;
    return Math.sin(progress * Math.PI);
  }

  // ---------------------------------------------------------------------------
  // Lighting
  // ---------------------------------------------------------------------------

  private updateLighting(hour: number, weatherClass: string): void {
    const sunIntensity = this.getSunIntensity(hour);
    const ambientIntensity = this.getAmbientIntensity(hour);

    // Weather dimming factor
    let weatherDim = 1.0;
    switch (weatherClass) {
      case 'cloudy': weatherDim = 0.6; break;
      case 'rainy':  weatherDim = 0.35; break;
      case 'storm':  weatherDim = 0.2; break;
      case 'typhoon': weatherDim = 0.15; break;
    }

    this.sunLight.intensity = sunIntensity * weatherDim;
    this.ambientLight.intensity = ambientIntensity * weatherDim;

    // Sun light color: warm at low elevation, white at peak
    const elevation = this.computeSunElevation(hour);
    if (elevation < 0.3 && elevation > 0) {
      this.sunLight.color.setHex(0xffaa66);
    } else {
      this.sunLight.color.setHex(0xffffff);
    }

    // Ambient color: blue-ish at night, warm during day
    if (hour < 5 || hour >= 20) {
      this.ambientLight.color.setHex(0x202040);
    } else if (hour < 7 || hour >= 17) {
      this.ambientLight.color.setHex(0x604040);
    } else {
      this.ambientLight.color.setHex(0x606080);
    }
  }

  // ---------------------------------------------------------------------------
  // Sky color (scene background / fog)
  // ---------------------------------------------------------------------------

  private computeSkyColor(hour: number): number {
    // Smooth transitions between phases
    if (hour < 5 || hour >= 20) {
      // Night
      return COLOR_NIGHT;
    }
    if (hour < 7) {
      // Dawn blend: night -> dawn -> day
      const t = (hour - 5) / 2;
      if (t < 0.5) {
        return lerpColor(COLOR_NIGHT, COLOR_DAWN, t * 2);
      }
      return lerpColor(COLOR_DAWN, COLOR_DAY, (t - 0.5) * 2);
    }
    if (hour < 17) {
      // Day
      return COLOR_DAY;
    }
    if (hour < 20) {
      // Dusk blend: day -> dusk -> night
      const t = (hour - 17) / 3;
      if (t < 0.5) {
        return lerpColor(COLOR_DAY, COLOR_DUSK, t * 2);
      }
      return lerpColor(COLOR_DUSK, COLOR_NIGHT, (t - 0.5) * 2);
    }
    return COLOR_NIGHT;
  }

  private updateSkyColor(hour: number, weatherClass: string): void {
    let skyColor = this.computeSkyColor(hour);

    // Weather adjustments
    switch (weatherClass) {
      case 'cloudy':
        skyColor = lerpColor(skyColor, 0x555566, 0.3);
        break;
      case 'rainy':
        skyColor = lerpColor(skyColor, 0x333344, 0.5);
        break;
      case 'storm':
        skyColor = lerpColor(skyColor, 0x1a1a2a, 0.7);
        break;
      case 'typhoon':
        skyColor = lerpColor(skyColor, 0x0a0a15, 0.8);
        break;
    }

    this.scene.background = new THREE.Color(skyColor);
    if (this.scene.fog) {
      (this.scene.fog as THREE.Fog).color.setHex(skyColor);
    }
  }

  // ---------------------------------------------------------------------------
  // Clouds
  // ---------------------------------------------------------------------------

  private initClouds(): void {
    const rng = seededRandom(42);

    for (let i = 0; i < NUM_CLOUD_GROUPS; i++) {
      const group: CloudGroup = {
        blobs: [],
        baseX: (rng() - 0.5) * CLOUD_SPREAD_X,
        baseZ: (rng() - 0.5) * CLOUD_SPREAD_Z,
        driftSpeed: 1.5 + rng() * 3.0,
      };

      // Each cloud group has 2-4 box blobs
      const blobCount = 2 + Math.floor(rng() * 3);
      for (let b = 0; b < blobCount; b++) {
        const w = 4 + rng() * 8;
        const h = 2 + rng() * 3;
        const d = 3 + rng() * 6;

        const geom = new THREE.BoxGeometry(w, h, d);
        const mat = new THREE.MeshBasicMaterial({
          color: 0xddddee,
          transparent: true,
          opacity: 0.7,
          fog: false,
          depthWrite: false,
        });

        const blob = new THREE.Mesh(geom, mat);
        blob.position.set(
          group.baseX + (rng() - 0.5) * 10,
          CLOUD_BASE_Y + (rng() - 0.5) * 3,
          group.baseZ + (rng() - 0.5) * 8,
        );

        group.blobs.push(blob);
        this.cloudContainer.add(blob);
      }

      this.cloudGroups.push(group);
    }
  }

  private updateClouds(hour: number, weatherClass: string, windSpeed: number): void {
    // Determine cloud style based on weather
    let cloudOpacity = 0.5;
    let cloudBrightness = 0xddddee;

    switch (weatherClass) {
      case 'cloudy':
        cloudOpacity = 0.75;
        cloudBrightness = 0xaaaabb;
        break;
      case 'rainy':
        cloudOpacity = 0.85;
        cloudBrightness = 0x777788;
        break;
      case 'storm':
        cloudOpacity = 0.92;
        cloudBrightness = 0x444455;
        break;
      case 'typhoon':
        cloudOpacity = 0.95;
        cloudBrightness = 0x333340;
        break;
    }

    // Time-of-day tint
    if (hour < 7 || hour >= 17) {
      // Dawn/dusk: warm tint
      cloudBrightness = lerpColor(cloudBrightness, 0xcc8866, 0.3);
    }
    if (hour < 5 || hour >= 20) {
      // Night: dark clouds
      cloudBrightness = lerpColor(cloudBrightness, 0x222233, 0.6);
      cloudOpacity *= 0.6;
    }

    // Drift increment based on wind (very slow, natural pace)
    const driftIncrement = windSpeed * 0.001;
    this.accumulatedDrift += driftIncrement;

    for (const group of this.cloudGroups) {
      const driftX = this.accumulatedDrift * group.driftSpeed;

      for (const blob of group.blobs) {
        // Apply drift, wrapping around
        let bx = blob.position.x + driftX * 0.1;
        if (bx > CLOUD_SPREAD_X) bx -= CLOUD_SPREAD_X * 2;
        if (bx < -CLOUD_SPREAD_X) bx += CLOUD_SPREAD_X * 2;
        blob.position.x = bx;

        // Update material
        const mat = blob.material as THREE.MeshBasicMaterial;
        mat.opacity = cloudOpacity;
        mat.color.setHex(cloudBrightness);
      }
    }
  }
}

// -----------------------------------------------------------------------------
// Utility: lerp between two hex colors
// -----------------------------------------------------------------------------
function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;

  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bv = Math.round(ab + (bb - ab) * t);

  return (r << 16) | (g << 8) | bv;
}
