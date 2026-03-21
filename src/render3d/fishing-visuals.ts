import * as THREE from 'three';
import type { FishingState } from '../core/fishing';
import { FishBuilder } from './fish-builder';

/**
 * FishingVisuals — Animates bobber, fishing line, hooked fish,
 * and rod bending based on fishing state.
 */

const BOBBER_REST_Y = -1.8;

export class FishingVisuals {
  private scene: THREE.Scene;

  // Hooked fish mesh (shown during nibble/fighting/landing)
  private hookedFishMesh: THREE.Group | null = null;
  private hookedFishColor = 0x6688AA;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /**
   * Update all fishing visuals each frame.
   */
  update(
    state: FishingState,
    timer: number,
    tension: number,
    bobber: THREE.Mesh,
    fmPos: THREE.Vector3,
    hookWorldPos: { x: number; z: number },
    fishColor: number,
    waterLevel: number,
    fishPulling: boolean,
  ): void {
    switch (state) {
      case 'idle':
        this.hideHookedFish();
        // Bobber rests near fisherman
        bobber.position.y = BOBBER_REST_Y + Math.sin(Date.now() * 0.002) * 0.1;
        bobber.visible = true;
        break;

      case 'casting': {
        // Bobber flies in an arc from fisherman to target
        const t = Math.min(1, timer / 0.5);
        const startX = fmPos.x - 3;
        const startY = fmPos.y + 1;
        const startZ = fmPos.z;
        const endX = hookWorldPos.x;
        const endZ = hookWorldPos.z;
        const endY = waterLevel;

        bobber.position.x = startX + (endX - startX) * t - fmPos.x; // relative to FM group
        bobber.position.z = startZ + (endZ - startZ) * t - fmPos.z;
        // Parabolic arc
        const arcHeight = 5;
        bobber.position.y = startY + (endY - startY) * t + arcHeight * Math.sin(t * Math.PI) - fmPos.y;
        bobber.visible = true;
        this.hideHookedFish();
        break;
      }

      case 'waiting':
        // Bobber floats on water with gentle bob
        bobber.position.x = hookWorldPos.x - fmPos.x;
        bobber.position.z = hookWorldPos.z - fmPos.z;
        bobber.position.y = waterLevel + Math.sin(Date.now() * 0.003) * 0.08 - fmPos.y;
        bobber.visible = true;
        this.hideHookedFish();
        break;

      case 'nibble': {
        // Bobber gets pulled down intermittently — fish is biting!
        const nibblePull = Math.sin(Date.now() * 0.015) * 0.3 - 0.2;
        bobber.position.x = hookWorldPos.x - fmPos.x;
        bobber.position.z = hookWorldPos.z - fmPos.z;
        bobber.position.y = waterLevel + nibblePull - fmPos.y;
        bobber.visible = true;

        // Show the biting fish near the bobber
        this.showHookedFish(
          hookWorldPos.x,
          waterLevel - 1.0 + Math.sin(Date.now() * 0.01) * 0.3,
          hookWorldPos.z + 0.5,
          fishColor,
          0.4, // small scale during nibble
        );
        break;
      }

      case 'hooked':
      case 'fighting': {
        // Bobber pulled under, fish fights
        const fightWobble = fishPulling
          ? Math.sin(Date.now() * 0.02) * 0.5  // violent when fish pulls
          : Math.sin(Date.now() * 0.005) * 0.1; // calm when resting
        bobber.position.x = hookWorldPos.x - fmPos.x + fightWobble * 0.3;
        bobber.position.z = hookWorldPos.z - fmPos.z;
        bobber.position.y = waterLevel - 0.5 + fightWobble * 0.2 - fmPos.y;
        bobber.visible = true;

        // Fish visible underwater, moving around
        const fishOffsetX = Math.sin(Date.now() * 0.003 + tension * 5) * (2 + tension * 3);
        const fishOffsetZ = Math.cos(Date.now() * 0.004) * 1.5;
        const fishDepth = waterLevel - 1.5 - tension * 2;
        this.showHookedFish(
          hookWorldPos.x + fishOffsetX,
          fishDepth,
          hookWorldPos.z + fishOffsetZ,
          fishColor,
          0.6 + tension * 0.4, // bigger when fighting hard
        );
        break;
      }

      case 'landing': {
        // Fish being pulled to surface
        const landT = Math.min(1, timer / 1.0);
        const fishX = hookWorldPos.x * (1 - landT) + fmPos.x * landT;
        const fishZ = hookWorldPos.z * (1 - landT) + fmPos.z * landT;
        const fishY = waterLevel - 1 + landT * 2; // rises out of water
        bobber.visible = false;
        this.showHookedFish(fishX, fishY, fishZ, fishColor, 0.8);
        break;
      }

      case 'caught': {
        // Fish displayed above water, slight spin
        const displayY = waterLevel + 1.5 + Math.sin(Date.now() * 0.005) * 0.2;
        if (this.hookedFishMesh) {
          this.hookedFishMesh.rotation.y += 0.02;
        }
        this.showHookedFish(fmPos.x - 2, displayY, fmPos.z, fishColor, 1.0);
        bobber.visible = false;
        break;
      }

      case 'escaped':
        this.hideHookedFish();
        bobber.position.y = BOBBER_REST_Y;
        bobber.visible = true;
        break;
    }
  }

  private showHookedFish(x: number, y: number, z: number, color: number, scale: number): void {
    if (!this.hookedFishMesh || this.hookedFishColor !== color) {
      this.hideHookedFish();
      const builder = new FishBuilder();
      this.hookedFishMesh = builder.createFish(color, 1.5);
      this.hookedFishColor = color;
      this.scene.add(this.hookedFishMesh);
    }
    this.hookedFishMesh.visible = true;
    this.hookedFishMesh.position.set(x, y, z);
    this.hookedFishMesh.scale.setScalar(scale);
  }

  private hideHookedFish(): void {
    if (this.hookedFishMesh) {
      this.hookedFishMesh.visible = false;
    }
  }

  dispose(): void {
    if (this.hookedFishMesh) {
      this.scene.remove(this.hookedFishMesh);
      this.hookedFishMesh = null;
    }
  }
}
