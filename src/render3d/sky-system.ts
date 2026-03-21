import * as THREE from 'three';
import {
  getSunPosition,
  getMoonPosition,
  DEFAULT_LAT,
  DEFAULT_LNG,
  type CelestialPosition,
} from '../core/astronomy';

/**
 * SkySystem — Sun, moon, stars, clouds, and day/night cycle.
 *
 * Sun/moon positions are calculated from real astronomical formulas
 * based on date/time and geographic coordinates (default: Geoje-do).
 */

// Sky color palette (hex) — realistic gradient from night to day
const COLOR_NIGHT = 0x080e1a;       // deep navy
const COLOR_DAWN_EARLY = 0x2a2040;  // purple-blue predawn
const COLOR_DAWN = 0xcc6633;        // warm orange sunrise
const COLOR_MORNING = 0x6699cc;     // soft morning blue
const COLOR_DAY = 0x5599dd;         // bright clear sky
const COLOR_DUSK = 0xdd7733;        // warm orange sunset
const COLOR_DUSK_LATE = 0x553355;   // purple-pink twilight
const COLOR_NIGHT_EARLY = 0x1a1830; // deep blue early night

// Celestial sphere radius (world units)
const SKY_RADIUS = 80;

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

  // Moon
  private moonMesh: THREE.Mesh;
  private moonGlowMesh: THREE.Mesh;
  private moonLight: THREE.DirectionalLight;
  private moonCanvas: HTMLCanvasElement;
  private moonCtx: CanvasRenderingContext2D;
  private moonTexture: THREE.CanvasTexture;
  private lastRenderedPhase = -1;

  // Stars
  private starField: THREE.Points;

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

    // --- Moon (canvas texture for phase visualization) ---
    this.moonCanvas = document.createElement('canvas');
    this.moonCanvas.width = 64;
    this.moonCanvas.height = 64;
    this.moonCtx = this.moonCanvas.getContext('2d')!;
    this.moonTexture = new THREE.CanvasTexture(this.moonCanvas);
    this.moonTexture.minFilter = THREE.NearestFilter;
    this.moonTexture.magFilter = THREE.NearestFilter;

    const moonGeom = new THREE.SphereGeometry(5, 16, 12);
    const moonMat = new THREE.MeshBasicMaterial({
      map: this.moonTexture,
      fog: false,
    });
    this.moonMesh = new THREE.Mesh(moonGeom, moonMat);
    this.moonMesh.name = 'moon';
    this.moonMesh.visible = false;
    scene.add(this.moonMesh);

    // Moon glow (larger halo around moon)
    const moonGlowGeom = new THREE.SphereGeometry(12, 10, 6);
    const moonGlowMat = new THREE.MeshBasicMaterial({
      color: 0xaabbdd,
      transparent: true,
      opacity: 0.2,
      fog: false,
      depthWrite: false,
    });
    this.moonGlowMesh = new THREE.Mesh(moonGlowGeom, moonGlowMat);
    this.moonGlowMesh.name = 'moon-glow';
    this.moonGlowMesh.visible = false;
    scene.add(this.moonGlowMesh);

    // Moon light (soft blue-white)
    this.moonLight = new THREE.DirectionalLight(0x6688bb, 0);
    this.moonLight.name = 'moon-light';
    scene.add(this.moonLight);

    // --- Stars ---
    this.starField = this.createStarField();
    this.starField.name = 'stars';
    this.starField.visible = false;
    scene.add(this.starField);

    // --- Lights ---
    this.sunLight = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sunLight.name = 'sun-light';
    scene.add(this.sunLight);

    this.ambientLight = new THREE.AmbientLight(0x8090a0, 0.8);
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

  update(
    date: Date,
    hour: number,
    weatherClass: string,
    windSpeed: number,
    moonPhase: number,
    lat = DEFAULT_LAT,
    lng = DEFAULT_LNG,
  ): void {
    const sunPos = getSunPosition(date, lat, lng);
    const moonPos = getMoonPosition(date, moonPhase, lat, lng);
    this.updateSun(hour, sunPos);
    this.updateMoon(moonPhase, moonPos);
    this.updateStars(hour);
    this.updateLighting(hour, weatherClass, moonPhase);
    this.updateSkyColor(hour, weatherClass);
    this.updateClouds(hour, weatherClass, windSpeed);
  }

  getSkyColor(hour: number): number {
    return this.computeSkyColor(hour);
  }

  getSunIntensity(_hour: number): number {
    // Scale so midday sun at ~60° altitude is near full intensity
    return Math.min(1.0, this.lastSunAltNorm * 2.0);
  }

  getAmbientIntensity(hour: number): number {
    // Higher daytime ambient for brighter overall scene
    if (hour < 5 || hour >= 20) return 0.3;
    if (hour < 7) return 0.3 + ((hour - 5) / 2) * 0.4;
    if (hour < 17) return 0.7;
    if (hour < 20) return 0.7 - ((hour - 17) / 3) * 0.4;
    return 0.3;
  }

  // Track last sun altitude for lighting calculations
  private lastSunAltNorm = 0;

  // ---------------------------------------------------------------------------
  // Celestial position → 3D world coordinate
  // ---------------------------------------------------------------------------

  /**
   * Convert altitude/azimuth to world position on sky dome.
   * Azimuth: 0=North(-Z), PI/2=East(+X), PI=South(+Z), 3PI/2=West(-X)
   */
  private celestialToWorld(pos: CelestialPosition, radius: number): THREE.Vector3 {
    const alt = pos.altitude;
    const az = pos.azimuth;

    // Horizontal distance from center
    const hDist = Math.cos(alt) * radius;

    // Map azimuth to world: 0=N(-Z), PI/2=E(+X)
    const x = Math.sin(az) * hDist;
    const z = -Math.cos(az) * hDist;
    const y = Math.sin(alt) * radius;

    return new THREE.Vector3(x, y, z);
  }

  // ---------------------------------------------------------------------------
  // Sun (astronomy-based)
  // ---------------------------------------------------------------------------

  private updateSun(_hour: number, sunPos: CelestialPosition): void {
    const visible = sunPos.altitude > -0.05; // slightly below horizon still glows
    const worldPos = this.celestialToWorld(sunPos, SKY_RADIUS);

    this.sunMesh.position.copy(worldPos);
    this.sunGlowMesh.position.copy(worldPos);
    this.sunLight.position.copy(worldPos);

    this.sunMesh.visible = visible;
    this.sunGlowMesh.visible = visible;

    // Normalized altitude (0-1) for lighting
    const altNorm = Math.max(0, sunPos.altitude / (Math.PI / 2));
    this.lastSunAltNorm = altNorm;

    // Sun color: orange near horizon, yellow high
    const sunColor = altNorm < 0.2 ? 0xff8844 : 0xffee88;
    (this.sunMesh.material as THREE.MeshBasicMaterial).color.setHex(sunColor);

    const glowMat = this.sunGlowMesh.material as THREE.MeshBasicMaterial;
    glowMat.color.setHex(altNorm < 0.2 ? 0xff6633 : 0xffdd66);
    glowMat.opacity = visible ? (altNorm < 0.2 ? 0.4 : 0.25) : 0;
  }

  // ---------------------------------------------------------------------------
  // Moon (astronomy-based)
  // ---------------------------------------------------------------------------

  private updateMoon(moonPhase: number, moonPos: CelestialPosition): void {
    const illumination = Math.sin(moonPhase * Math.PI);
    const visible = moonPos.altitude > -0.05 && illumination > 0.02;

    this.moonMesh.visible = visible;
    this.moonGlowMesh.visible = visible;

    if (visible) {
      const worldPos = this.celestialToWorld(moonPos, SKY_RADIUS);
      this.moonMesh.position.copy(worldPos);
      this.moonGlowMesh.position.copy(worldPos);
      this.moonLight.position.copy(worldPos);

      this.moonMesh.scale.setScalar(1);

      // Redraw moon phase texture (only when phase changes noticeably)
      const phaseKey = Math.round(moonPhase * 100);
      if (phaseKey !== this.lastRenderedPhase) {
        this.lastRenderedPhase = phaseKey;
        this.drawMoonPhase(moonPhase);
        this.moonTexture.needsUpdate = true;
      }

      // Make moon face the camera
      this.moonMesh.lookAt(0, this.moonMesh.position.y, 0);

      const glowMat = this.moonGlowMesh.material as THREE.MeshBasicMaterial;
      glowMat.opacity = illumination * 0.2;

      this.moonLight.intensity = illumination * 0.3;
    } else {
      this.moonLight.intensity = 0;
    }
  }

  /**
   * Draw moon phase on canvas texture.
   * Uses the classic terminator-line approach:
   * - Draw bright circle (full moon)
   * - Draw dark ellipse on one side (shadow)
   * - Ellipse width varies with phase (0=full cover, 0.5=zero width)
   */
  private drawMoonPhase(phase: number): void {
    const ctx = this.moonCtx;
    const size = 64;
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 2;

    // Clear
    ctx.clearRect(0, 0, size, size);

    // Draw bright moon disk
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#eeeedd';
    ctx.fill();

    // Add subtle surface texture (craters)
    ctx.fillStyle = 'rgba(180,180,170,0.3)';
    ctx.beginPath(); ctx.arc(cx - 5, cy - 8, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 8, cy + 3, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx - 3, cy + 10, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 4, cy - 4, 2, 0, Math.PI * 2); ctx.fill();

    // Draw shadow using terminator line
    // phase 0 = new (all dark), 0.25 = first quarter (right half lit),
    // 0.5 = full (all lit), 0.75 = last quarter (left half lit), 1 = new again
    const isWaxing = phase <= 0.5;
    // terminatorX: how far the terminator is from center
    // 0 = at center (half moon), ±r = at edge (new/full)
    let terminatorX: number;
    if (isWaxing) {
      // phase 0→0.5: terminator goes from +r (fully dark) to -r (fully lit)
      terminatorX = r * Math.cos(phase * Math.PI * 2); // +r at 0, 0 at 0.25, -r at 0.5
    } else {
      // phase 0.5→1: terminator goes from -r (fully lit) to +r (fully dark)
      terminatorX = r * Math.cos(phase * Math.PI * 2);
    }

    // Shadow: draw the dark portion
    ctx.save();
    // Clip to moon circle
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#050510';

    if (isWaxing) {
      // Shadow on the LEFT side
      // Draw rectangle from left edge to terminator, shaped by ellipse
      ctx.beginPath();
      // Left half: always dark for waxing
      ctx.ellipse(cx + terminatorX, cy, Math.abs(terminatorX > 0 ? r : terminatorX), r, 0, -Math.PI / 2, Math.PI / 2, terminatorX > 0);
      ctx.lineTo(cx - r, cy + r);
      ctx.lineTo(cx - r, cy - r);
      ctx.closePath();
      ctx.fill();
    } else {
      // Shadow on the RIGHT side
      ctx.beginPath();
      ctx.ellipse(cx + terminatorX, cy, Math.abs(terminatorX < 0 ? r : terminatorX), r, 0, -Math.PI / 2, Math.PI / 2, terminatorX < 0);
      ctx.lineTo(cx + r, cy + r);
      ctx.lineTo(cx + r, cy - r);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Stars
  // ---------------------------------------------------------------------------

  private createStarField(): THREE.Points {
    const STAR_COUNT = 200;
    const STAR_RADIUS = 120;
    const positions = new Float32Array(STAR_COUNT * 3);
    const sizes = new Float32Array(STAR_COUNT);

    for (let i = 0; i < STAR_COUNT; i++) {
      // Random position on upper hemisphere
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45; // upper 45% of sky
      const r = STAR_RADIUS;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi); // always positive (above)
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      sizes[i] = 0.3 + Math.random() * 0.7; // varying brightness
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      fog: false,
      depthWrite: false,
    });

    return new THREE.Points(geom, mat);
  }

  private updateStars(hour: number): void {
    // Stars visible during dark hours (20:00 - 05:00)
    const isDark = hour >= 20 || hour < 5;
    const isTwilight = (hour >= 18 && hour < 20) || (hour >= 5 && hour < 7);

    this.starField.visible = isDark || isTwilight;

    if (this.starField.visible) {
      const mat = this.starField.material as THREE.PointsMaterial;
      if (isDark) {
        mat.opacity = 0.8;
      } else {
        // Fade during twilight
        const fade = hour >= 18
          ? (hour - 18) / 2  // evening: fade in
          : 1 - (hour - 5) / 2; // morning: fade out
        mat.opacity = Math.max(0, Math.min(0.8, fade * 0.8));
      }

      // Slow rotation for subtle twinkling effect
      this.starField.rotation.y += 0.0001;
    }
  }

  // ---------------------------------------------------------------------------
  // Lighting
  // ---------------------------------------------------------------------------

  private updateLighting(_hour: number, weatherClass: string, moonPhase = 0): void {
    const sunAlt = this.lastSunAltNorm; // 0 (horizon) to 1 (zenith)
    const sunUp = sunAlt > 0;

    // --- Sun directional light ---
    // Strong direct sunlight: 4.0 at zenith, 1.5 at horizon
    const baseSunIntensity = sunUp ? 1.5 + sunAlt * 2.5 : 0;

    // Weather dimming — clouds block direct sunlight
    let weatherDim = 1.0;
    switch (weatherClass) {
      case 'cloudy':  weatherDim = 0.6; break;
      case 'rainy':   weatherDim = 0.35; break;
      case 'storm':   weatherDim = 0.15; break;
      case 'typhoon': weatherDim = 0.08; break;
    }

    this.sunLight.intensity = baseSunIntensity * weatherDim;

    // Sun color: rich warm tones at low angles for sunset/sunrise effect
    if (sunAlt < 0.1 && sunUp) {
      this.sunLight.color.setHex(0xff6622); // deep orange-red at horizon
    } else if (sunAlt < 0.25 && sunUp) {
      this.sunLight.color.setHex(0xff9944); // warm orange
    } else if (sunAlt < 0.5 && sunUp) {
      this.sunLight.color.setHex(0xffeebb); // warm yellow-white
    } else {
      this.sunLight.color.setHex(0xffffff); // pure white at peak
    }

    // --- Ambient light ---
    // Clouds INCREASE ambient slightly (diffuse scattering)
    const cloudAmbientBoost = weatherClass === 'cloudy' ? 0.15
      : weatherClass === 'rainy' ? 0.1 : 0;

    // Smooth ambient transition: night → twilight → day
    let ambientBase: number;
    if (!sunUp) {
      ambientBase = 0.35;
    } else if (sunAlt < 0.1) {
      // Golden hour / twilight: warm but still visible
      ambientBase = 0.5 + sunAlt * 5.0; // 0.5 → 1.0
    } else if (sunAlt < 0.3) {
      // Morning/evening: bright
      ambientBase = 1.0;
    } else {
      // Full daytime: maximum brightness
      ambientBase = 1.1;
    }

    const isNight = !sunUp;
    const moonIllumination = Math.sin(moonPhase * Math.PI);
    const moonBoost = isNight ? moonIllumination * 0.15 : 0;

    this.ambientLight.intensity = (ambientBase + cloudAmbientBoost + moonBoost) * Math.max(0.3, weatherDim);

    // Ambient color: smooth transition matching sky
    if (isNight) {
      const nightColor = moonIllumination > 0.5 ? 0x354565 : 0x252840;
      this.ambientLight.color.setHex(nightColor);
    } else if (sunAlt < 0.1) {
      // Golden hour: rich warm amber
      this.ambientLight.color.setHex(0xcc8855);
    } else if (sunAlt < 0.25) {
      // Early morning / late afternoon: warm
      this.ambientLight.color.setHex(0xb0a088);
    } else {
      // Daytime: bright neutral with slight blue sky tint
      this.ambientLight.color.setHex(0xb0c0d0);
    }
  }

  // ---------------------------------------------------------------------------
  // Sky color (scene background / fog)
  // ---------------------------------------------------------------------------

  private computeSkyColor(hour: number): number {
    // Multi-stage sky color with smooth blending
    // Night (0-4:30) → Predawn (4:30-5:30) → Sunrise (5:30-6:30) →
    // Morning (6:30-8) → Day (8-16) → Presunset (16-17:30) →
    // Sunset (17:30-18:30) → Twilight (18:30-19:30) → Night (19:30+)

    if (hour < 4.5)  return COLOR_NIGHT;
    if (hour < 5.5)  return lerpColor(COLOR_NIGHT, COLOR_DAWN_EARLY, (hour - 4.5));
    if (hour < 6.5)  return lerpColor(COLOR_DAWN_EARLY, COLOR_DAWN, (hour - 5.5));
    if (hour < 7.5)  return lerpColor(COLOR_DAWN, COLOR_MORNING, (hour - 6.5));
    if (hour < 8.5)  return lerpColor(COLOR_MORNING, COLOR_DAY, (hour - 7.5));
    if (hour < 16)   return COLOR_DAY;
    if (hour < 17)   return lerpColor(COLOR_DAY, COLOR_MORNING, (hour - 16));
    if (hour < 18)   return lerpColor(COLOR_MORNING, COLOR_DUSK, (hour - 17));
    if (hour < 19)   return lerpColor(COLOR_DUSK, COLOR_DUSK_LATE, (hour - 18));
    if (hour < 20)   return lerpColor(COLOR_DUSK_LATE, COLOR_NIGHT_EARLY, (hour - 19));
    if (hour < 21)   return lerpColor(COLOR_NIGHT_EARLY, COLOR_NIGHT, (hour - 20));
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
    const driftIncrement = windSpeed * 0.00005;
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
