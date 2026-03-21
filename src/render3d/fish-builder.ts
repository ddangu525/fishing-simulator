import * as THREE from 'three';

/**
 * Streamlined fish mesh factory.
 *
 * Builds a fish Group from LatheGeometry (hexagonal cross-section body)
 * plus box/sphere sub-meshes for fins, eyes, and mouth.
 */
export class FishBuilder {
  /**
   * Create a complete fish mesh group.
   * @param color  Base body color (hex, e.g. 0x3388aa)
   * @param size   Reference length multiplier (1 = ~1 unit long)
   */
  createFish(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();

    // -- Materials ----------------------------------------------------------
    const bodyMat = new THREE.MeshLambertMaterial({
      color,
      flatShading: true,
    });

    const finColor = Math.floor(
      new THREE.Color(color).multiplyScalar(0.55).getHex(),
    );
    const finMat = new THREE.MeshLambertMaterial({
      color: finColor,
      flatShading: true,
    });

    const bellyColor = new THREE.Color(color)
      .lerp(new THREE.Color(0xdddddd), 0.4)
      .getHex();
    const bellyMat = new THREE.MeshLambertMaterial({
      color: bellyColor,
      flatShading: true,
    });

    // -- Body (LatheGeometry) -----------------------------------------------
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0, 0),                 // tail tip
      new THREE.Vector2(s * 0.06, s * 0.10),   // tail base
      new THREE.Vector2(s * 0.15, s * 0.25),   // taper
      new THREE.Vector2(s * 0.26, s * 0.45),   // widest belly
      new THREE.Vector2(s * 0.28, s * 0.60),   // max girth
      new THREE.Vector2(s * 0.24, s * 0.78),   // front taper
      new THREE.Vector2(s * 0.16, s * 0.90),   // forehead
      new THREE.Vector2(s * 0.08, s * 0.98),   // snout
      new THREE.Vector2(0, s * 1.05),           // nose tip
    ];

    const segments = 6; // hexagonal cross-section
    const bodyGeom = new THREE.LatheGeometry(profile, segments);
    // Default lathe axis is Y. Rotate so the long axis (Y) points along +X.
    bodyGeom.rotateX(-Math.PI / 2);
    bodyGeom.rotateY(-Math.PI / 2);

    const body = new THREE.Mesh(bodyGeom, bodyMat);
    group.add(body);

    // -- Belly (flat lighter slab under the body) ---------------------------
    const bellyGeom = new THREE.BoxGeometry(s * 0.70, s * 0.04, s * 0.30);
    const belly = new THREE.Mesh(bellyGeom, bellyMat);
    belly.position.set(s * 0.15, -s * 0.18, 0);
    group.add(belly);

    // -- Tail fin (V-fork) --------------------------------------------------
    this._buildTailFin(group, finMat, s);

    // -- Dorsal fin (top) ---------------------------------------------------
    const dorsalGeom = new THREE.BoxGeometry(s * 0.30, s * 0.14, s * 0.03);
    const dorsal = new THREE.Mesh(dorsalGeom, finMat);
    dorsal.position.set(s * 0.10, s * 0.26, 0);
    group.add(dorsal);

    // -- Anal fin (bottom rear) ---------------------------------------------
    const analGeom = new THREE.BoxGeometry(s * 0.16, s * 0.08, s * 0.03);
    const anal = new THREE.Mesh(analGeom, finMat);
    anal.position.set(-s * 0.10, -s * 0.22, 0);
    group.add(anal);

    // -- Pectoral fins (two side fins, angled down) -------------------------
    for (const side of [-1, 1]) {
      const pectoralGeom = new THREE.BoxGeometry(s * 0.18, s * 0.06, s * 0.03);
      const pectoral = new THREE.Mesh(pectoralGeom, finMat);
      pectoral.position.set(s * 0.25, -s * 0.10, side * s * 0.24);
      pectoral.rotation.x = side * 0.5;
      group.add(pectoral);
    }

    // -- Eyes (white spheres protruding from body) --------------------------
    const eyeWhiteMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      flatShading: true,
    });
    const pupilMat = new THREE.MeshLambertMaterial({
      color: 0x111111,
      flatShading: true,
    });

    for (const side of [-1, 1]) {
      const eyeGeom = new THREE.SphereGeometry(s * 0.07, 5, 4);
      const eye = new THREE.Mesh(eyeGeom, eyeWhiteMat);
      eye.position.set(s * 0.52, s * 0.10, side * s * 0.22);
      group.add(eye);

      const pupilGeom = new THREE.SphereGeometry(s * 0.04, 4, 3);
      const pupil = new THREE.Mesh(pupilGeom, pupilMat);
      pupil.position.set(s * 0.56, s * 0.10, side * s * 0.25);
      group.add(pupil);
    }

    // -- Mouth (dark slit at nose tip) --------------------------------------
    const mouthMat = new THREE.MeshLambertMaterial({
      color: 0x222222,
      flatShading: true,
    });
    const mouthGeom = new THREE.BoxGeometry(s * 0.06, s * 0.03, s * 0.10);
    const mouth = new THREE.Mesh(mouthGeom, mouthMat);
    mouth.position.set(s * 0.58, -s * 0.02, 0);
    group.add(mouth);

    return group;
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  /**
   * Build a V-forked tail fin: two angled lobes plus a caudal peduncle
   * connector bridging them to the body.
   */
  private _buildTailFin(
    group: THREE.Group,
    material: THREE.MeshLambertMaterial,
    s: number,
  ): void {
    // Caudal peduncle (connector from body to fork)
    const peduncleGeom = new THREE.BoxGeometry(s * 0.10, s * 0.06, s * 0.04);
    const peduncle = new THREE.Mesh(peduncleGeom, material);
    peduncle.position.set(-s * 0.40, 0, 0);
    group.add(peduncle);

    // Upper lobe
    const upperGeom = new THREE.BoxGeometry(s * 0.20, s * 0.04, s * 0.03);
    const upper = new THREE.Mesh(upperGeom, material);
    upper.position.set(-s * 0.52, s * 0.08, 0);
    upper.rotation.z = 0.4;
    group.add(upper);

    // Lower lobe
    const lowerGeom = new THREE.BoxGeometry(s * 0.20, s * 0.04, s * 0.03);
    const lower = new THREE.Mesh(lowerGeom, material);
    lower.position.set(-s * 0.52, -s * 0.08, 0);
    lower.rotation.z = -0.4;
    group.add(lower);
  }
}
