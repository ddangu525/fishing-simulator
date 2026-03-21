import * as THREE from 'three';
import type { FishAgent } from '../core/types';

const MAX_SPLASHES = 8;
const SPLASH_DURATION = 0.8; // seconds
const SPLASH_CHANCE = 0.0008; // per active near-surface fish per second

interface Splash {
  position: THREE.Vector3;
  startTime: number;
  active: boolean;
}

export class SurfaceActivity {
  private scene: THREE.Scene;
  private splashes: Splash[] = [];
  private meshPool: THREE.Mesh[] = [];
  private ringPool: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    // Pre-allocate splash meshes (white semi-transparent spheres)
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xccddee,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < MAX_SPLASHES; i++) {
      // Splash droplet
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 4, 3), splashMat.clone());
      mesh.visible = false;
      scene.add(mesh);
      this.meshPool.push(mesh);
      // Ripple ring
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.5, 8), ringMat.clone());
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      scene.add(ring);
      this.ringPool.push(ring);

      this.splashes.push({ position: new THREE.Vector3(), startTime: 0, active: false });
    }
  }

  update(dt: number, now: number, agents: FishAgent[], waterLevel: number, gridW: number, gridH: number): void {
    // Check for new splashes from near-surface active fish
    for (const agent of agents) {
      if (!agent.isActive) continue;
      // Fish near surface (depth > -2m from water)
      if (agent.position.z > -2 && agent.position.z < 0) {
        if (Math.random() < SPLASH_CHANCE * dt) {
          this.spawnSplash(agent, waterLevel, gridW, gridH, now);
        }
      }
    }

    // Animate active splashes
    for (let i = 0; i < MAX_SPLASHES; i++) {
      const s = this.splashes[i];
      if (!s.active) continue;

      const elapsed = now - s.startTime;
      if (elapsed > SPLASH_DURATION) {
        s.active = false;
        this.meshPool[i].visible = false;
        this.ringPool[i].visible = false;
        continue;
      }

      const t = elapsed / SPLASH_DURATION; // 0→1

      // Splash: rises then falls
      const splashY = s.position.y + Math.sin(t * Math.PI) * 1.5;
      this.meshPool[i].position.set(s.position.x, splashY, s.position.z);
      this.meshPool[i].scale.setScalar(1 - t * 0.7);
      (this.meshPool[i].material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - t);
      this.meshPool[i].visible = true;

      // Ring: expands outward
      this.ringPool[i].position.set(s.position.x, s.position.y + 0.05, s.position.z);
      const ringScale = 1 + t * 3;
      this.ringPool[i].scale.setScalar(ringScale);
      (this.ringPool[i].material as THREE.MeshBasicMaterial).opacity = 0.3 * (1 - t);
      this.ringPool[i].visible = true;
    }
  }

  private spawnSplash(agent: FishAgent, waterLevel: number, gridW: number, gridH: number, now: number): void {
    // Find inactive splash slot
    const idx = this.splashes.findIndex(s => !s.active);
    if (idx === -1) return;

    // Convert grid → world coordinates
    const wx = (agent.position.x / gridW) * 100 - 50;
    const wz = (agent.position.y / gridH) * 50 - 25;

    this.splashes[idx].position.set(wx, waterLevel, wz);
    this.splashes[idx].startTime = now;
    this.splashes[idx].active = true;
  }

  dispose(): void {
    for (const m of this.meshPool) this.scene.remove(m);
    for (const r of this.ringPool) this.scene.remove(r);
  }
}
