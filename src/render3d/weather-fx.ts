import * as THREE from 'three';

/**
 * WeatherFX — Rain particles and weather visual effects for the 3D renderer.
 *
 * Rain: THREE.Points with BufferGeometry, 500-1000 particles.
 * Only visible during rainy/storm/typhoon weather.
 * Storm: more particles, faster fall speed, occasional lightning flashes.
 */

const RAIN_COUNT_NORMAL = 500;
const RAIN_COUNT_STORM = 1000;
const RAIN_SPAWN_Y = 30;
const RAIN_BOTTOM_Y = -5;
const RAIN_FALL_SPEED = 25;
const RAIN_STORM_FALL_SPEED = 45;

// Lightning flash parameters
const LIGHTNING_MIN_INTERVAL = 3.0;  // seconds between possible flashes
const LIGHTNING_CHANCE = 0.3;        // chance per interval during storms
const LIGHTNING_DURATION = 0.15;     // seconds

export class WeatherFX {

  // Rain system
  private rainGeometry: THREE.BufferGeometry;
  private rainPoints: THREE.Points;
  private rainPositions: Float32Array;
  private rainVelocities: Float32Array; // individual fall speeds
  private rainCount: number;
  private isActive = false;

  // Lightning
  private lightningLight: THREE.PointLight;
  private lightningTimer = 0;
  private lightningActive = false;
  private lightningRemaining = 0;

  constructor(scene: THREE.Scene) {
    this.rainCount = RAIN_COUNT_STORM; // allocate max, control visibility via count

    // --- Rain particles ---
    this.rainPositions = new Float32Array(this.rainCount * 3);
    this.rainVelocities = new Float32Array(this.rainCount);

    // Initialize particle positions randomly in a volume
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 120;     // x: spread
      this.rainPositions[i * 3 + 1] = Math.random() * (RAIN_SPAWN_Y - RAIN_BOTTOM_Y) + RAIN_BOTTOM_Y; // y
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 80;  // z: spread
      this.rainVelocities[i] = 0.8 + Math.random() * 0.4; // individual speed multiplier
    }

    this.rainGeometry = new THREE.BufferGeometry();
    this.rainGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.rainPositions, 3),
    );

    const rainMaterial = new THREE.PointsMaterial({
      color: 0x99aacc,
      size: 0.15,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      fog: false,
    });

    this.rainPoints = new THREE.Points(this.rainGeometry, rainMaterial);
    this.rainPoints.name = 'rain';
    this.rainPoints.visible = false;
    scene.add(this.rainPoints);

    // --- Lightning light ---
    this.lightningLight = new THREE.PointLight(0xccccff, 0, 200);
    this.lightningLight.position.set(0, 40, 0);
    this.lightningLight.name = 'lightning';
    scene.add(this.lightningLight);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  update(
    dt: number,
    weatherClass: string,
    windSpeed: number,
    _waveHeight: number,
  ): void {
    const shouldRain = weatherClass === 'rainy' || weatherClass === 'storm' || weatherClass === 'typhoon';
    const isStorm = weatherClass === 'storm' || weatherClass === 'typhoon';

    // Toggle rain visibility
    if (shouldRain && !this.isActive) {
      this.isActive = true;
      this.rainPoints.visible = true;
    } else if (!shouldRain && this.isActive) {
      this.isActive = false;
      this.rainPoints.visible = false;
      this.lightningLight.intensity = 0;
      this.lightningActive = false;
    }

    if (!this.isActive) return;

    // Determine active particle count and fall speed
    const activeCount = isStorm ? RAIN_COUNT_STORM : RAIN_COUNT_NORMAL;
    const baseFallSpeed = isStorm ? RAIN_STORM_FALL_SPEED : RAIN_FALL_SPEED;
    const windDrift = windSpeed * 0.3;

    // Update rain particle positions
    this.updateRainParticles(dt, activeCount, baseFallSpeed, windDrift);

    // Update draw range to only render active particles
    this.rainGeometry.setDrawRange(0, activeCount);

    // Update rain material opacity based on intensity
    const mat = this.rainPoints.material as THREE.PointsMaterial;
    mat.opacity = isStorm ? 0.8 : 0.5;
    mat.size = isStorm ? 0.2 : 0.15;

    // Lightning flashes during storms
    if (isStorm) {
      this.updateLightning(dt);
    } else {
      this.lightningLight.intensity = 0;
      this.lightningActive = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Rain particle simulation
  // ---------------------------------------------------------------------------

  private updateRainParticles(
    dt: number,
    activeCount: number,
    baseFallSpeed: number,
    windDrift: number,
  ): void {
    for (let i = 0; i < activeCount; i++) {
      const idx = i * 3;
      const speedMul = this.rainVelocities[i];

      // Fall downward
      this.rainPositions[idx + 1] -= baseFallSpeed * speedMul * dt;

      // Wind drift (horizontal)
      this.rainPositions[idx] += windDrift * dt;
      this.rainPositions[idx + 2] += windDrift * 0.3 * dt;

      // Reset particle when it falls below bottom
      if (this.rainPositions[idx + 1] < RAIN_BOTTOM_Y) {
        this.rainPositions[idx] = (Math.random() - 0.5) * 120;
        this.rainPositions[idx + 1] = RAIN_SPAWN_Y + Math.random() * 5;
        this.rainPositions[idx + 2] = (Math.random() - 0.5) * 80;
      }

      // Wrap horizontally if too far
      if (this.rainPositions[idx] > 70) this.rainPositions[idx] -= 140;
      if (this.rainPositions[idx] < -70) this.rainPositions[idx] += 140;
      if (this.rainPositions[idx + 2] > 50) this.rainPositions[idx + 2] -= 100;
      if (this.rainPositions[idx + 2] < -50) this.rainPositions[idx + 2] += 100;
    }

    // Mark positions as needing update
    const posAttr = this.rainGeometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // Lightning
  // ---------------------------------------------------------------------------

  private updateLightning(dt: number): void {
    if (this.lightningActive) {
      // Flash is ongoing — decay
      this.lightningRemaining -= dt;
      if (this.lightningRemaining <= 0) {
        this.lightningActive = false;
        this.lightningLight.intensity = 0;
      } else {
        // Flicker: intensity varies during flash
        const t = this.lightningRemaining / LIGHTNING_DURATION;
        this.lightningLight.intensity = t * (3 + Math.random() * 2);
      }
    } else {
      // Check if we should trigger a new flash
      this.lightningTimer += dt;
      if (this.lightningTimer >= LIGHTNING_MIN_INTERVAL) {
        this.lightningTimer = 0;
        if (Math.random() < LIGHTNING_CHANCE) {
          this.lightningActive = true;
          this.lightningRemaining = LIGHTNING_DURATION;
          // Randomize lightning position
          this.lightningLight.position.set(
            (Math.random() - 0.5) * 80,
            35 + Math.random() * 15,
            (Math.random() - 0.5) * 60,
          );
          this.lightningLight.intensity = 5;
        }
      }
    }
  }
}
