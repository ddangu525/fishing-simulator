import * as THREE from 'three';

/**
 * Voxel-style fisherman + fishing equipment builder.
 *
 * All body parts use box geometries (Minecraft-style) with
 * MeshLambertMaterial { flatShading: true }.
 */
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
  build(): { group: THREE.Group; bobber: THREE.Mesh } {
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

    // -- Body (red jacket) ------------------------------------------------
    const bodyMat = this._mat(FishermanBuilder.C_JACKET);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.2, 0.7),
      bodyMat,
    );
    body.position.set(0, 2.1, 0);
    group.add(body);

    // -- Head (skin-coloured) ---------------------------------------------
    const headMat = this._mat(FishermanBuilder.C_SKIN);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.55, 0.65),
      headMat,
    );
    head.position.set(0, 3.0, 0);
    group.add(head);

    // -- Hat (blue bucket hat) --------------------------------------------
    const hatMat = this._mat(FishermanBuilder.C_HAT);
    const hat = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.35, 0.85),
      hatMat,
    );
    hat.position.set(0, 3.5, 0);
    group.add(hat);

    // -- Fishing rod (thin box, angled) -----------------------------------
    const rodMat = this._mat(FishermanBuilder.C_ROD);
    const rod = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 0.08, 0.08),
      rodMat,
    );
    rod.position.set(-1.5, 3.8, 0);
    rod.rotation.z = 0.7;
    group.add(rod);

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

    return { group, bobber };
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
