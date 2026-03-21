import * as THREE from 'three';

/**
 * Voxel-style fisherman + fishing equipment builder.
 *
 * All body parts use box geometries (Minecraft-style) with
 * MeshLambertMaterial { flatShading: true }.
 */
/** References to animatable body parts. */
export interface FishermanParts {
  bodyPivot: THREE.Group;      // upper body (waist pivot) — lean forward/back
  armPivot: THREE.Group;       // right arm + rod — casting/reeling motion
  leftArmPivot: THREE.Group;   // left arm — reel cranking, idle sway
  rod: THREE.Mesh;             // fishing rod — bends under tension
  head: THREE.Mesh;            // head — look direction
}

export class FishermanBuilder {
  // -- Colour palette (matches 2D fisherman renderer) ---------------------
  private static readonly C_BOOTS   = 0x1a1410;
  private static readonly C_PANTS   = 0x3a5028;
  private static readonly C_JACKET  = 0xbb3333;
  private static readonly C_SKIN    = 0xd4a070;
  private static readonly C_HAT     = 0x2a4a6a;
  private static readonly C_ROD     = 0x8a7050;
  private static readonly C_BOBBER  = 0xee3322;

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  /**
   * Build the fisherman figure together with the fishing rod, line, and
   * bobber.  The bobber mesh is returned separately so it can be animated
   * (e.g. bobbing on the water surface).
   *
   * Group origin: y = 0 corresponds to the feet resting on the rock.
   */
  /** Animatable body parts returned from build(). */
  static readonly POSE_IDLE = 'idle';

  build(): {
    group: THREE.Group;
    bobber: THREE.Mesh;
    parts: FishermanParts;
  } {
    const group = new THREE.Group();

    // -- Boots (two dark boxes) -------------------------------------------
    const bootMat = this._mat(FishermanBuilder.C_BOOTS);
    for (const side of [-1, 1]) {
      const boot = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.5, 0.6),
        bootMat,
      );
      boot.position.set(side * 0.35, 0.25, 0);
      group.add(boot);
    }

    // -- Legs (two green boxes) -------------------------------------------
    const legMat = this._mat(FishermanBuilder.C_PANTS);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 1.0, 0.45),
        legMat,
      );
      leg.position.set(side * 0.30, 1.0, 0);
      group.add(leg);
    }

    // -- Body (red jacket) — pivot point for leaning ----------------------
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 1.5, 0); // pivot at waist
    group.add(bodyPivot);

    const bodyMat = this._mat(FishermanBuilder.C_JACKET);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.2, 0.7),
      bodyMat,
    );
    body.position.set(0, 0.6, 0); // relative to pivot

    // -- Head (skin-coloured) — attached to body pivot --------------------
    const headMat = this._mat(FishermanBuilder.C_SKIN);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.55, 0.65),
      headMat,
    );
    head.position.set(0, 1.5, 0);

    // -- Hat (blue bucket hat) --------------------------------------------
    const hatMat = this._mat(FishermanBuilder.C_HAT);
    const hat = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.35, 0.85),
      hatMat,
    );
    hat.position.set(0, 2.0, 0);

    // -- Right arm (rod arm) — separate pivot for casting/reeling ---------
    const armPivot = new THREE.Group();
    armPivot.position.set(-0.3, 1.2, -0.25); // right shoulder
    const armMat = this._mat(FishermanBuilder.C_JACKET);
    const rightUpperArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.55, 0.28),
      armMat,
    );
    rightUpperArm.position.set(0, -0.28, 0);
    armPivot.add(rightUpperArm);

    // Right forearm + hand (skin colored)
    const skinMat = this._mat(FishermanBuilder.C_SKIN);
    const rightForearm = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.45, 0.24),
      skinMat,
    );
    rightForearm.position.set(0, -0.75, 0);
    armPivot.add(rightForearm);

    // -- Fishing rod — attached to arm pivot ------------------------------
    const rodMat = this._mat(FishermanBuilder.C_ROD);
    const rod = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 0.08, 0.08),
      rodMat,
    );
    rod.position.set(-1.2, -0.6, 0);
    rod.rotation.z = 0.3;
    armPivot.add(rod);

    // -- Left arm (free arm) — separate pivot for reeling motion ----------
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.3, 1.2, 0.25); // left shoulder
    const leftUpperArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.55, 0.28),
      armMat,
    );
    leftUpperArm.position.set(0, -0.28, 0);
    leftArmPivot.add(leftUpperArm);

    const leftForearm = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.45, 0.24),
      skinMat,
    );
    leftForearm.position.set(0, -0.75, 0);
    leftArmPivot.add(leftForearm);

    bodyPivot.add(body);
    bodyPivot.add(head);
    bodyPivot.add(hat);
    bodyPivot.add(armPivot);
    bodyPivot.add(leftArmPivot);

    // -- Fishing line (thin transparent Line) -----------------------------
    const lineGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-3, 5, 0),
      new THREE.Vector3(-7, -1.5, 0),
    ]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xc0ddf0,
      transparent: true,
      opacity: 0.6,
    });
    const line = new THREE.Line(lineGeom, lineMat);
    group.add(line);

    // -- Bobber (small red box at line end) --------------------------------
    const bobberMat = this._mat(FishermanBuilder.C_BOBBER);
    const bobber = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.35, 0.35),
      bobberMat,
    );
    bobber.position.set(-7, -1.8, 0);
    group.add(bobber);

    return {
      group,
      bobber,
      parts: { bodyPivot, armPivot, leftArmPivot, rod, head },
    };
  }

  /**
   * Build a lantern that sits beside the fisherman.
   * Returns the lantern group and its PointLight for runtime on/off control.
   */
  buildLantern(): { group: THREE.Group; light: THREE.PointLight } {
    const group = new THREE.Group();

    // Lantern body (small dark box with yellow glass)
    const frameMat = this._mat(0x444444);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.5, 0.3),
      frameMat,
    );
    frame.position.set(0, 0.25, 0);
    group.add(frame);

    // Glass (emissive yellow-orange)
    const glassMat = new THREE.MeshBasicMaterial({
      color: 0xffaa33,
      transparent: true,
      opacity: 0.9,
    });
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.35, 0.22),
      glassMat,
    );
    glass.position.set(0, 0.25, 0);
    group.add(glass);

    // Handle (small arc on top)
    const handleMat = this._mat(0x666666);
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.15, 0.04),
      handleMat,
    );
    handle.position.set(0, 0.58, 0);
    group.add(handle);

    // Point light (warm orange glow, reaches nearby water/terrain)
    const light = new THREE.PointLight(0xffaa44, 0, 25, 1.2);
    light.position.set(0, 0.4, 0);
    group.add(light);

    return { group, light };
  }

  /**
   * Build the fishing equipment that surrounds the fisherman on the rock.
   *
   * Positions are relative to the fisherman's origin (FM).  Y values are
   * offset upward by `rockY` so equipment sits on the rock surface.
   */
  buildEquipment(): THREE.Group {
    const group = new THREE.Group();
    const ry = 0; // group is positioned at FM which already has the correct Y

    // -- Parasol ----------------------------------------------------------
    this._buildParasol(group, 3, ry, -2);

    // -- Tackle box -------------------------------------------------------
    this._buildTackleBox(group, 1.5, ry, 1.5);

    // -- Bucket -----------------------------------------------------------
    this._buildBucket(group, 0.8, ry, -1.2);

    // -- Cooler -----------------------------------------------------------
    this._buildCooler(group, 3, ry, 1);

    // -- Landing net ------------------------------------------------------
    this._buildLandingNet(group, 4.5, ry, -0.5);

    // -- Bait box ---------------------------------------------------------
    this._buildBaitBox(group, -0.5, ry, 0.8);

    // -- Spare rod --------------------------------------------------------
    this._buildSpareRod(group, 2, ry, 2.5);

    return group;
  }

  /**
   * Build environment props specific to the fishing location.
   * Props are positioned relative to FM (fisherman position).
   */
  buildEnvironment(props: Array<{ type: string; x: number; z: number; length?: number }>): THREE.Group {
    const group = new THREE.Group();

    for (const prop of props) {
      switch (prop.type) {
        case 'lighthouse':
          this._buildLighthouse(group, prop.x, 0, prop.z);
          break;
        case 'tetrapod':
          this._buildTetrapod(group, prop.x, -1.5, prop.z);
          break;
        case 'platform':
          this._buildPlatform(group, prop.x, -0.3, prop.z);
          break;
        case 'bollard':
          this._buildBollard(group, prop.x, 0, prop.z);
          break;
        case 'pier':
          this._buildPier(group, prop.x, -0.5, prop.z, prop.length ?? 5);
          break;
        case 'rock_pile':
          this._buildRockPile(group, prop.x, -0.5, prop.z);
          break;
      }
    }

    return group;
  }

  // -----------------------------------------------------------------------
  // Environment builders (private)
  // -----------------------------------------------------------------------

  private _buildLighthouse(parent: THREE.Group, x: number, y: number, z: number): void {
    // Base (wider cylinder)
    const baseMat = this._mat(0xddddcc);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.5, 1.5, 6),
      baseMat,
    );
    base.position.set(x, y + 0.75, z);
    parent.add(base);

    // Tower
    const towerMat = this._mat(0xeeeeee);
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 1.0, 6, 6),
      towerMat,
    );
    tower.position.set(x, y + 4.5, z);
    parent.add(tower);

    // Red stripe band
    const stripeMat = this._mat(0xcc3333);
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.8, 0.8, 6),
      stripeMat,
    );
    stripe.position.set(x, y + 5.5, z);
    parent.add(stripe);

    // Lantern room (top)
    const roomMat = this._mat(0x333333);
    const room = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.7, 1.2, 6),
      roomMat,
    );
    room.position.set(x, y + 8, z);
    parent.add(room);

    // Light (yellow glass)
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });
    const lightMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 6, 4),
      lightMat,
    );
    lightMesh.position.set(x, y + 8, z);
    parent.add(lightMesh);

    // Roof (cone)
    const roofMat = this._mat(0x444444);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.0, 1.0, 6),
      roofMat,
    );
    roof.position.set(x, y + 9, z);
    parent.add(roof);
  }

  private _buildTetrapod(parent: THREE.Group, x: number, y: number, z: number): void {
    // Simplified tetrapod: 4 legs from center
    const mat = this._mat(0x888888);
    const legLength = 1.2;
    const legRadius = 0.15;

    // Center hub
    const hub = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 4, 3),
      mat,
    );
    hub.position.set(x, y + legLength * 0.5, z);
    parent.add(hub);

    // 4 legs pointing in tetrahedral directions
    const dirs = [
      { dx: 1, dy: -0.5, dz: 0 },
      { dx: -0.5, dy: -0.5, dz: 0.87 },
      { dx: -0.5, dy: -0.5, dz: -0.87 },
      { dx: 0, dy: 1, dz: 0 },
    ];
    for (const d of dirs) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(legRadius, legRadius * 1.5, legLength, 4),
        mat,
      );
      leg.position.set(
        x + d.dx * legLength * 0.4,
        y + legLength * 0.5 + d.dy * legLength * 0.4,
        z + d.dz * legLength * 0.4,
      );
      // Point leg outward
      leg.lookAt(
        x + d.dx * legLength,
        y + legLength * 0.5 + d.dy * legLength,
        z + d.dz * legLength,
      );
      leg.rotateX(Math.PI / 2);
      parent.add(leg);
    }
  }

  private _buildPlatform(parent: THREE.Group, x: number, y: number, z: number): void {
    // Flat rock / fishing platform — irregular shape
    const mat = this._mat(0x5a5a50);
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(3, 0.3, 2.5),
      mat,
    );
    platform.position.set(x, y + 0.15, z);
    platform.rotation.y = 0.15; // slightly angled
    parent.add(platform);

    // Small step
    const stepMat = this._mat(0x4a4a42);
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.2, 1),
      stepMat,
    );
    step.position.set(x + 1.2, y + 0.35, z);
    parent.add(step);
  }

  private _buildBollard(parent: THREE.Group, x: number, y: number, z: number): void {
    // Mooring bollard (계선주)
    const mat = this._mat(0x444444);
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.15, 0.8, 6),
      mat,
    );
    post.position.set(x, y + 0.4, z);
    parent.add(post);

    // Top cap
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.12, 0.15, 6),
      mat,
    );
    cap.position.set(x, y + 0.85, z);
    parent.add(cap);
  }

  private _buildPier(parent: THREE.Group, x: number, y: number, z: number, length: number): void {
    // Simple wooden pier extending toward sea (-x direction)
    const plankMat = this._mat(0x6a5030);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.15, 1.8),
      plankMat,
    );
    deck.position.set(x - length / 2, y + 0.6, z);
    parent.add(deck);

    // Support posts
    const postMat = this._mat(0x4a3820);
    for (let i = 0; i < Math.ceil(length / 2); i++) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 1.5, 0.2),
        postMat,
      );
      post.position.set(x - i * 2, y - 0.1, z - 0.7);
      parent.add(post);
      const post2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 1.5, 0.2),
        postMat,
      );
      post2.position.set(x - i * 2, y - 0.1, z + 0.7);
      parent.add(post2);
    }
  }

  private _buildRockPile(parent: THREE.Group, x: number, y: number, z: number): void {
    // Cluster of 3-5 natural-looking rocks
    const mat = this._mat(0x555550);
    const sizes = [
      { sx: 0.8, sy: 0.6, sz: 0.7, dx: 0, dz: 0 },
      { sx: 0.5, sy: 0.4, sz: 0.6, dx: 0.5, dz: 0.3 },
      { sx: 0.6, sy: 0.5, sz: 0.5, dx: -0.3, dz: 0.4 },
      { sx: 0.4, sy: 0.3, sz: 0.4, dx: 0.2, dz: -0.4 },
    ];
    for (const s of sizes) {
      const rock = new THREE.Mesh(
        new THREE.BoxGeometry(s.sx, s.sy, s.sz),
        mat,
      );
      rock.position.set(x + s.dx, y + s.sy / 2, z + s.dz);
      rock.rotation.y = Math.random() * 0.5;
      parent.add(rock);
    }
  }

  // -----------------------------------------------------------------------
  // Equipment builders (private)
  // -----------------------------------------------------------------------

  /**
   * Parasol: vertical pole + cone canopy + white stripe cone.
   */
  private _buildParasol(
    parent: THREE.Group,
    x: number,
    ry: number,
    z: number,
  ): void {
    // Pole
    const poleMat = this._mat(0x888888);
    const pole = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 4.5, 0.1),
      poleMat,
    );
    pole.position.set(x, ry + 2.25, z);
    parent.add(pole);

    // Main canopy (cone)
    const canopyMat = new THREE.MeshLambertMaterial({
      color: 0x2266aa,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const canopyGeom = new THREE.ConeGeometry(2.5, 1.2, 8);
    const canopy = new THREE.Mesh(canopyGeom, canopyMat);
    canopy.position.set(x, ry + 4.8, z);
    parent.add(canopy);

    // White stripe (slightly smaller cone layered on top)
    const stripeMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const stripeGeom = new THREE.ConeGeometry(2.3, 0.4, 8);
    const stripe = new THREE.Mesh(stripeGeom, stripeMat);
    stripe.position.set(x, ry + 4.95, z);
    parent.add(stripe);
  }

  /**
   * Tackle box: green box with yellow latch stripe.
   */
  private _buildTackleBox(
    parent: THREE.Group,
    x: number,
    ry: number,
    z: number,
  ): void {
    const boxMat = this._mat(0x2a5a2a);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.6, 0.7),
      boxMat,
    );
    box.position.set(x, ry + 0.3, z);
    parent.add(box);

    // Yellow latch
    const latchMat = this._mat(0xc0c040);
    const latch = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.5, 0.08),
      latchMat,
    );
    latch.position.set(x, ry + 0.3, z + 0.36);
    parent.add(latch);
  }

  /**
   * Bucket: gray box with an arc handle (torus segment).
   */
  private _buildBucket(
    parent: THREE.Group,
    x: number,
    ry: number,
    z: number,
  ): void {
    const bucketMat = this._mat(0x787878);
    const bucket = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.8, 0.7),
      bucketMat,
    );
    bucket.position.set(x, ry + 0.4, z);
    parent.add(bucket);

    // Handle (half-torus above the bucket)
    const handleMat = new THREE.MeshLambertMaterial({
      color: 0x909090,
      flatShading: true,
    });
    const handleGeom = new THREE.TorusGeometry(0.30, 0.03, 4, 8, Math.PI);
    const handle = new THREE.Mesh(handleGeom, handleMat);
    handle.position.set(x, ry + 0.9, z);
    handle.rotation.x = Math.PI;
    parent.add(handle);
  }

  /**
   * Cooler: white-blue box with blue lid.
   */
  private _buildCooler(
    parent: THREE.Group,
    x: number,
    ry: number,
    z: number,
  ): void {
    // Body
    const coolerMat = this._mat(0xd8e8f0);
    const cooler = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.7, 0.8),
      coolerMat,
    );
    cooler.position.set(x, ry + 0.35, z);
    parent.add(cooler);

    // Lid
    const lidMat = this._mat(0x3388bb);
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.12, 0.8),
      lidMat,
    );
    lid.position.set(x, ry + 0.76, z);
    parent.add(lid);
  }

  /**
   * Landing net: leaning pole with a torus hoop at the end.
   */
  private _buildLandingNet(
    parent: THREE.Group,
    x: number,
    ry: number,
    z: number,
  ): void {
    // Pole (leaning at an angle)
    const poleMat = this._mat(0x555555);
    const pole = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 3.0, 0.08),
      poleMat,
    );
    pole.position.set(x, ry + 1.3, z);
    pole.rotation.z = -0.25;
    parent.add(pole);

    // Hoop (torus at the top end of the pole)
    const hoopMat = new THREE.MeshLambertMaterial({
      color: 0x444444,
      flatShading: true,
    });
    const hoopGeom = new THREE.TorusGeometry(0.45, 0.04, 6, 10);
    const hoop = new THREE.Mesh(hoopGeom, hoopMat);
    hoop.position.set(x - 0.7, ry + 2.7, z);
    hoop.rotation.y = Math.PI / 2;
    parent.add(hoop);
  }

  /**
   * Bait box: small red box.
   */
  private _buildBaitBox(
    parent: THREE.Group,
    x: number,
    ry: number,
    z: number,
  ): void {
    const baitMat = this._mat(0xaa3333);
    const baitBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.35, 0.4),
      baitMat,
    );
    baitBox.position.set(x, ry + 0.175, z);
    parent.add(baitBox);
  }

  /**
   * Spare rod: thin box leaning against an imaginary support.
   */
  private _buildSpareRod(
    parent: THREE.Group,
    x: number,
    ry: number,
    z: number,
  ): void {
    const rodMat = this._mat(0x7a6040);
    const rod = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 3.5, 0.06),
      rodMat,
    );
    rod.position.set(x, ry + 1.5, z);
    rod.rotation.z = -0.18;
    parent.add(rod);
  }

  // -----------------------------------------------------------------------
  // Utility
  // -----------------------------------------------------------------------

  /** Shorthand: create a flat-shaded MeshLambertMaterial. */
  private _mat(color: number): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ color, flatShading: true });
  }
}
