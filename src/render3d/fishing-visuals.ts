import * as THREE from 'three';
import type { FishingState } from '../core/fishing';
import type { FishermanParts } from './fisherman-builder';
import { FishBuilder } from './fish-builder';

/**
 * FishingVisuals — Animates bobber, fishing line, hooked fish,
 * and fisherman body based on fishing state.
 */

const BOBBER_REST_Y = -1.8;

// Fisherman pose targets (radians)
const POSE = {
  idle:     { body: 0,     arm: 0,     leftArm: 0.1,   rod: 0.3  },
  casting:  { body: -0.15, arm: -1.2,  leftArm: -0.5,  rod: -0.3 },
  castFwd:  { body: 0.2,   arm: 0.8,   leftArm: 0.3,   rod: 0.6  },
  waiting:  { body: 0.05,  arm: 0.1,   leftArm: 0.15,  rod: 0.35 },
  nibble:   { body: 0.25,  arm: 0.3,   leftArm: 0.3,   rod: 0.5  },
  fighting: { body: -0.3,  arm: -0.4,  leftArm: -0.3,  rod: 0.1  },
  reeling:  { body: -0.2,  arm: 0,     leftArm: 0,     rod: 0.2  },
  landing:  { body: 0.1,   arm: 0.6,   leftArm: 0.4,   rod: 0.8  },
  caught:   { body: 0,     arm: -0.5,  leftArm: -0.5,  rod: -0.2 },
};

export class FishingVisuals {
  private scene: THREE.Scene;

  // Hooked fish mesh (shown during nibble/fighting/landing)
  private hookedFishMesh: THREE.Group | null = null;
  private hookedFishColor = 0x6688AA;
  private hookedFishSpeciesId = '';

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
    parts?: FishermanParts,
    speciesId?: string,
  ): void {
    // Animate fisherman body
    if (parts) this.animateFisherman(state, timer, tension, fishPulling, parts);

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
          speciesId,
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
          speciesId,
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
        this.showHookedFish(fishX, fishY, fishZ, fishColor, 0.8, speciesId);
        break;
      }

      case 'caught': {
        bobber.visible = false;

        if (timer < 1.5) {
          // Phase 1: Display fish with spin (trophy moment)
          const displayY = fmPos.y + 2.0 + Math.sin(Date.now() * 0.005) * 0.2;
          if (this.hookedFishMesh) {
            this.hookedFishMesh.rotation.y += 0.03;
          }
          this.showHookedFish(fmPos.x - 2, displayY, fmPos.z, fishColor, 1.0, speciesId);
        } else {
          // Phase 2: Fish arcs into the bucket (바스켓)
          // Bucket is at FM + (0.8, 0, -1.2) relative
          const bucketX = fmPos.x + 0.8;
          const bucketY = fmPos.y + 0.5;
          const bucketZ = fmPos.z - 1.2;
          const arcT = Math.min(1, (timer - 1.5) / 1.0); // 1 second arc

          const startX = fmPos.x - 2;
          const startY = fmPos.y + 2.0;
          const startZ = fmPos.z;

          const px = startX + (bucketX - startX) * arcT;
          const py = startY + (bucketY - startY) * arcT + Math.sin(arcT * Math.PI) * 1.5; // arc up
          const pz = startZ + (bucketZ - startZ) * arcT;

          // Shrink as it enters bucket
          const scale = 1.0 - arcT * 0.7;

          if (arcT >= 1) {
            this.hideHookedFish(); // gone into bucket
          } else {
            this.showHookedFish(px, py, pz, fishColor, scale, speciesId);
            if (this.hookedFishMesh) {
              this.hookedFishMesh.rotation.y += 0.05;
              this.hookedFishMesh.rotation.x = arcT * Math.PI * 0.5;
            }
          }
        }
        break;
      }

      case 'escaped':
        this.hideHookedFish();
        bobber.position.y = BOBBER_REST_Y;
        bobber.visible = true;
        break;
    }
  }

  /**
   * Animate fisherman body parts based on fishing state.
   * Uses smooth interpolation (lerp) for natural-looking transitions.
   */
  private animateFisherman(
    state: FishingState,
    timer: number,
    tension: number,
    fishPulling: boolean,
    parts: FishermanParts,
  ): void {
    let target = POSE.idle;
    const lerpSpeed = 0.08; // smooth transition speed

    switch (state) {
      case 'idle':
        target = POSE.idle;
        // Gentle breathing sway
        parts.bodyPivot.rotation.x += Math.sin(Date.now() * 0.001) * 0.001;
        break;

      case 'casting':
        // Two-phase: wind-up (0-0.25s) then throw (0.25-0.5s)
        target = timer < 0.25 ? POSE.casting : POSE.castFwd;
        break;

      case 'waiting':
        target = POSE.waiting;
        // Occasional arm adjustment
        parts.armPivot.rotation.z += Math.sin(Date.now() * 0.0008) * 0.005;
        break;

      case 'nibble':
        target = POSE.nibble;
        // Quick startled motion — body jerks forward
        if (timer < 0.3) {
          parts.bodyPivot.rotation.x = 0.3;
        }
        break;

      case 'hooked':
        target = POSE.fighting;
        break;

      case 'fighting':
        if (fishPulling) {
          // Fish pulling: fisherman leans back hard, both arms brace
          target = { body: -0.35 - tension * 0.15, arm: -0.5, leftArm: -0.4, rod: 0.05 };
          // Struggle vibration
          parts.bodyPivot.rotation.z = Math.sin(Date.now() * 0.03) * 0.03;
          // Left arm grips rod firmly
          parts.leftArmPivot.rotation.z = Math.sin(Date.now() * 0.025) * 0.05;
        } else {
          // Reeling: right arm holds rod, LEFT arm cranks reel
          target = POSE.reeling;
          parts.bodyPivot.rotation.z = 0;
          // Left arm cranking motion (circular reel handle)
          parts.leftArmPivot.rotation.x = Math.sin(Date.now() * 0.012) * 0.4;
          parts.leftArmPivot.rotation.z = Math.cos(Date.now() * 0.012) * 0.2;
        }
        // Rod bends under tension
        parts.rod.rotation.z = POSE.idle.rod - tension * 0.5;
        break;

      case 'landing':
        target = POSE.landing;
        break;

      case 'caught':
        // Celebration: both arms up, pump fists
        target = POSE.caught;
        parts.armPivot.rotation.z = Math.sin(Date.now() * 0.005) * 0.3 - 0.5;
        parts.leftArmPivot.rotation.z = Math.sin(Date.now() * 0.006 + 1) * 0.3 + 0.5;
        parts.bodyPivot.rotation.z = Math.sin(Date.now() * 0.003) * 0.05;
        break;

      case 'escaped':
        // Disappointed slump
        target = { body: 0.15, arm: 0.3, leftArm: 0.3, rod: 0.5 };
        break;
    }

    // Smooth lerp toward target pose
    parts.bodyPivot.rotation.x += (target.body - parts.bodyPivot.rotation.x) * lerpSpeed;
    parts.armPivot.rotation.x += (target.arm - parts.armPivot.rotation.x) * lerpSpeed;
    // Left arm lerp (skip during fighting/caught — handled above with direct motion)
    if (state !== 'fighting' && state !== 'caught') {
      parts.leftArmPivot.rotation.x += (target.leftArm - parts.leftArmPivot.rotation.x) * lerpSpeed;
      parts.leftArmPivot.rotation.z *= 0.95; // decay any leftover z rotation
    }
    if (state !== 'fighting') {
      parts.rod.rotation.z += (target.rod - parts.rod.rotation.z) * lerpSpeed;
    }
  }

  private showHookedFish(x: number, y: number, z: number, color: number, scale: number, speciesId?: string): void {
    const sid = speciesId ?? '';
    if (!this.hookedFishMesh || this.hookedFishColor !== color || this.hookedFishSpeciesId !== sid) {
      this.hideHookedFish();
      const builder = new FishBuilder();
      this.hookedFishMesh = builder.createCreature(sid, color, 1.5);
      this.hookedFishColor = color;
      this.hookedFishSpeciesId = sid;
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
