import * as THREE from 'three';
import type { Vec2 } from '../core/types';

/**
 * CurrentParticles — windy.com-style streamline particles for tidal current visualization.
 *
 * Particles flow along the current direction with speed proportional to magnitude.
 * Color transitions from blue (slow) to red (fast).
 * Particles respawn at random positions when they reach end-of-life.
 */

const PARTICLE_COUNT = 150;
const PARTICLE_LIFETIME = 4; // seconds
const SPEED_SCALE = 30; // visual speed multiplier
const SPREAD_X = 80; // spawn area width
const SPREAD_Z = 40; // spawn area depth

interface Particle {
  age: number;
  maxAge: number;
}

export class CurrentParticles {
  private points: THREE.Points;
  private geometry: THREE.BufferGeometry;
  private positions: Float32Array;
  private colors: Float32Array;
  private particles: Particle[];
  private visible = false;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(PARTICLE_COUNT * 3);
    this.colors = new Float32Array(PARTICLE_COUNT * 3);
    this.particles = [];

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.3,
      vertexColors: true,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, material);
    this.points.visible = false;
    scene.add(this.points);

    // Initialize particles
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        age: Math.random() * PARTICLE_LIFETIME, // stagger initial ages
        maxAge: PARTICLE_LIFETIME * (0.7 + Math.random() * 0.6),
      });
      this.respawn(i);
    }
  }

  private respawn(i: number): void {
    const i3 = i * 3;
    this.positions[i3] = (Math.random() - 0.5) * SPREAD_X;
    this.positions[i3 + 1] = 0.05 + Math.random() * 0.1; // just above water surface
    this.positions[i3 + 2] = (Math.random() - 0.5) * SPREAD_Z;
    this.particles[i].age = 0;
    this.particles[i].maxAge = PARTICLE_LIFETIME * (0.7 + Math.random() * 0.6);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.points.visible = v;
  }

  update(dt: number, currentForce: Vec2, waterLevel: number): void {
    if (!this.visible) return;

    const magnitude = Math.sqrt(currentForce.x ** 2 + currentForce.y ** 2);
    // Normalize direction
    const dirX = magnitude > 0.001 ? currentForce.x / magnitude : 0;
    const dirZ = magnitude > 0.001 ? currentForce.y / magnitude : 0;
    const speed = magnitude * SPEED_SCALE;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particles[i];
      p.age += dt;

      if (p.age >= p.maxAge) {
        this.respawn(i);
        continue;
      }

      const i3 = i * 3;

      // Move along current direction
      this.positions[i3] += dirX * speed * dt;
      this.positions[i3 + 1] = waterLevel + 0.05 + Math.sin(p.age * 3 + i) * 0.02; // slight bob
      this.positions[i3 + 2] += dirZ * speed * dt;

      // Wrap around if out of bounds
      if (Math.abs(this.positions[i3]) > SPREAD_X / 2) this.respawn(i);
      if (Math.abs(this.positions[i3 + 2]) > SPREAD_Z / 2) this.respawn(i);

      // Color: blue(slow) → cyan → yellow → red(fast)
      // Fade based on age (appear/disappear smoothly)
      const lifeFrac = p.age / p.maxAge;
      const fade = lifeFrac < 0.1 ? lifeFrac / 0.1
        : lifeFrac > 0.8 ? (1 - lifeFrac) / 0.2
          : 1;
      const speedNorm = Math.min(1, magnitude * 50); // normalize speed to 0-1

      // Blue (0,0.4,1) → Cyan (0,0.8,1) → Yellow (1,0.9,0) → Red (1,0.2,0)
      let r: number, g: number, b: number;
      if (speedNorm < 0.33) {
        const t = speedNorm / 0.33;
        r = 0; g = 0.4 + t * 0.4; b = 1;
      } else if (speedNorm < 0.66) {
        const t = (speedNorm - 0.33) / 0.33;
        r = t; g = 0.8 + t * 0.1; b = 1 - t;
      } else {
        const t = (speedNorm - 0.66) / 0.34;
        r = 1; g = 0.9 - t * 0.7; b = 0;
      }

      this.colors[i3] = r * fade;
      this.colors[i3 + 1] = g * fade;
      this.colors[i3 + 2] = b * fade;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }
}
