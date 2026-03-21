import * as THREE from 'three';

/** Species IDs that use the standard fish mesh. */
const STANDARD_FISH = new Set([
  'black_bream', 'red_bream', 'rockfish', 'black_rockfish', 'sea_bass',
  'girella', 'mullet', 'halfbeak', 'horse_mackerel', 'greenling',
  'surf_perch', 'parrotfish',
]);

/**
 * Creature mesh factory.
 *
 * Builds species-specific Groups using low-poly / voxel-style geometry
 * (BoxGeometry, SphereGeometry, ConeGeometry, CylinderGeometry) with
 * MeshLambertMaterial + flatShading.
 */
export class FishBuilder {
  /** Cache: key = "speciesId_color_size" → prototype Group (clone for reuse) */
  private cache = new Map<string, THREE.Group>();

  // ---------------------------------------------------------------------------
  // Public dispatcher
  // ---------------------------------------------------------------------------

  /**
   * Create the appropriate creature mesh for a given species.
   * Uses internal cache — identical species+color+size combos share geometry.
   */
  createCreature(speciesId: string, color: number, size: number): THREE.Group {
    const key = `${speciesId}_${color}_${Math.round(size * 10)}`;
    const cached = this.cache.get(key);
    if (cached) return cached.clone();

    const mesh = this._buildCreature(speciesId, color, size);
    this.cache.set(key, mesh);
    return mesh.clone();
  }

  private _buildCreature(speciesId: string, color: number, size: number): THREE.Group {
    if (STANDARD_FISH.has(speciesId)) return this.createFish(color, size);

    switch (speciesId) {
      case 'flounder':     return this.createFlatFish(color, size);
      case 'puffer':       return this.createPufferFish(color, size);
      case 'mackerel':     return this.createSleekFish(color, size);
      case 'spear_squid':  return this.createSquid(color, size);
      case 'octopus':      return this.createOctopus(color, size);
      case 'blue_crab':    return this.createCrab(color, size);
      case 'sea_urchin':   return this.createUrchin(color, size);
      case 'starfish':     return this.createStarfish(color, size);
      case 'top_shell':    return this.createShell(color, size);
      default:             return this.createFish(color, size);
    }
  }

  // ---------------------------------------------------------------------------
  // Standard fish (existing)
  // ---------------------------------------------------------------------------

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

    // -- Eyes ---------------------------------------------------------------
    this._addEyes(group, s, s * 0.52, s * 0.10, s * 0.22);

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

  // ---------------------------------------------------------------------------
  // Flat fish (flounder)
  // ---------------------------------------------------------------------------

  createFlatFish(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const finMat = this._mat(this._darken(color, 0.55));

    // Wide flat oval body
    const bodyGeom = new THREE.BoxGeometry(s * 0.9, s * 0.08, s * 0.55);
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    group.add(body);

    // Lighter underside
    const bellyMat = this._mat(this._lighten(color, 0.4));
    const bellyGeom = new THREE.BoxGeometry(s * 0.85, s * 0.02, s * 0.50);
    const belly = new THREE.Mesh(bellyGeom, bellyMat);
    belly.position.set(0, -s * 0.04, 0);
    group.add(belly);

    // Small tail
    const tailGeom = new THREE.BoxGeometry(s * 0.18, s * 0.06, s * 0.25);
    const tail = new THREE.Mesh(tailGeom, finMat);
    tail.position.set(-s * 0.50, 0, 0);
    group.add(tail);

    // Both eyes on top (flounder characteristic)
    const eyeWhiteMat = this._mat(0xffffff);
    const pupilMat = this._mat(0x111111);
    for (const zOff of [0.08, -0.04]) {
      const eyeGeom = new THREE.SphereGeometry(s * 0.06, 5, 4);
      const eye = new THREE.Mesh(eyeGeom, eyeWhiteMat);
      eye.position.set(s * 0.25, s * 0.07, s * zOff);
      group.add(eye);

      const pupilGeom = new THREE.SphereGeometry(s * 0.035, 4, 3);
      const pupil = new THREE.Mesh(pupilGeom, pupilMat);
      pupil.position.set(s * 0.28, s * 0.10, s * zOff);
      group.add(pupil);
    }

    // Side fins (thin flat)
    for (const side of [-1, 1]) {
      const finGeom = new THREE.BoxGeometry(s * 0.5, s * 0.02, s * 0.08);
      const fin = new THREE.Mesh(finGeom, finMat);
      fin.position.set(0, 0, side * s * 0.30);
      group.add(fin);
    }

    return group;
  }

  // ---------------------------------------------------------------------------
  // Puffer fish
  // ---------------------------------------------------------------------------

  createPufferFish(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const finMat = this._mat(this._darken(color, 0.55));

    // Spherical body
    const bodyGeom = new THREE.SphereGeometry(s * 0.35, 6, 5);
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    group.add(body);

    // Lighter belly patch
    const bellyMat = this._mat(this._lighten(color, 0.5));
    const bellyGeom = new THREE.SphereGeometry(s * 0.28, 5, 4);
    const belly = new THREE.Mesh(bellyGeom, bellyMat);
    belly.position.set(0, -s * 0.10, 0);
    group.add(belly);

    // Small tail
    const tailGeom = new THREE.BoxGeometry(s * 0.12, s * 0.14, s * 0.03);
    const tail = new THREE.Mesh(tailGeom, finMat);
    tail.position.set(-s * 0.38, 0, 0);
    group.add(tail);

    // Small side fins
    for (const side of [-1, 1]) {
      const finGeom = new THREE.BoxGeometry(s * 0.10, s * 0.06, s * 0.03);
      const fin = new THREE.Mesh(finGeom, finMat);
      fin.position.set(s * 0.10, -s * 0.05, side * s * 0.33);
      group.add(fin);
    }

    // Big eyes
    this._addEyes(group, s, s * 0.20, s * 0.12, s * 0.25, 0.09, 0.05);

    // Mouth
    const mouthMat = this._mat(0x222222);
    const mouthGeom = new THREE.BoxGeometry(s * 0.06, s * 0.04, s * 0.08);
    const mouth = new THREE.Mesh(mouthGeom, mouthMat);
    mouth.position.set(s * 0.33, -s * 0.02, 0);
    group.add(mouth);

    return group;
  }

  // ---------------------------------------------------------------------------
  // Sleek fish (mackerel) — torpedo shape
  // ---------------------------------------------------------------------------

  createSleekFish(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const finMat = this._mat(this._darken(color, 0.55));

    // Elongated torpedo body via LatheGeometry
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(s * 0.04, s * 0.08),
      new THREE.Vector2(s * 0.12, s * 0.25),
      new THREE.Vector2(s * 0.18, s * 0.45),
      new THREE.Vector2(s * 0.20, s * 0.60),
      new THREE.Vector2(s * 0.17, s * 0.80),
      new THREE.Vector2(s * 0.10, s * 0.95),
      new THREE.Vector2(s * 0.04, s * 1.10),
      new THREE.Vector2(0, s * 1.20),
    ];
    const bodyGeom = new THREE.LatheGeometry(profile, 6);
    bodyGeom.rotateX(-Math.PI / 2);
    bodyGeom.rotateY(-Math.PI / 2);
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    group.add(body);

    // Belly streak
    const bellyMat = this._mat(this._lighten(color, 0.5));
    const bellyGeom = new THREE.BoxGeometry(s * 0.80, s * 0.03, s * 0.20);
    const belly = new THREE.Mesh(bellyGeom, bellyMat);
    belly.position.set(s * 0.15, -s * 0.14, 0);
    group.add(belly);

    // Forked tail (sharper fork for mackerel)
    this._buildTailFin(group, finMat, s);

    // Small dorsal
    const dorsalGeom = new THREE.BoxGeometry(s * 0.20, s * 0.10, s * 0.02);
    const dorsal = new THREE.Mesh(dorsalGeom, finMat);
    dorsal.position.set(s * 0.10, s * 0.20, 0);
    group.add(dorsal);

    // Pectoral fins
    for (const side of [-1, 1]) {
      const finGeom = new THREE.BoxGeometry(s * 0.14, s * 0.04, s * 0.02);
      const fin = new THREE.Mesh(finGeom, finMat);
      fin.position.set(s * 0.30, -s * 0.08, side * s * 0.18);
      fin.rotation.x = side * 0.4;
      group.add(fin);
    }

    // Eyes
    this._addEyes(group, s, s * 0.58, s * 0.06, s * 0.16);

    return group;
  }

  // ---------------------------------------------------------------------------
  // Squid
  // ---------------------------------------------------------------------------

  createSquid(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const finMat = this._mat(this._darken(color, 0.6));

    // Elongated cone/tube mantle (pointed end faces backward)
    const mantleGeom = new THREE.ConeGeometry(s * 0.18, s * 0.80, 6);
    mantleGeom.rotateZ(Math.PI / 2); // point along -X (rear)
    const mantle = new THREE.Mesh(mantleGeom, bodyMat);
    mantle.position.set(-s * 0.05, 0, 0);
    group.add(mantle);

    // Head (box connecting mantle to tentacles)
    const headGeom = new THREE.BoxGeometry(s * 0.20, s * 0.28, s * 0.28);
    const head = new THREE.Mesh(headGeom, bodyMat);
    head.position.set(s * 0.30, 0, 0);
    group.add(head);

    // 2 long tentacles extending forward
    for (const side of [-1, 1]) {
      const tentGeom = new THREE.BoxGeometry(s * 0.50, s * 0.03, s * 0.03);
      const tent = new THREE.Mesh(tentGeom, finMat);
      tent.position.set(s * 0.60, -s * 0.04, side * s * 0.06);
      tent.rotation.z = side * 0.05;
      group.add(tent);
    }

    // 2 fins at rear (triangular boxes)
    for (const side of [-1, 1]) {
      const finGeom = new THREE.BoxGeometry(s * 0.20, s * 0.03, s * 0.15);
      const fin = new THREE.Mesh(finGeom, finMat);
      fin.position.set(-s * 0.35, 0, side * s * 0.15);
      fin.rotation.x = side * 0.2;
      group.add(fin);
    }

    // Eyes on sides of head
    this._addEyes(group, s, s * 0.32, s * 0.04, s * 0.18);

    return group;
  }

  // ---------------------------------------------------------------------------
  // Octopus
  // ---------------------------------------------------------------------------

  createOctopus(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const tentMat = this._mat(this._darken(color, 0.7));

    // Round head/mantle
    const headGeom = new THREE.SphereGeometry(s * 0.30, 6, 5);
    const head = new THREE.Mesh(headGeom, bodyMat);
    head.position.set(0, s * 0.10, 0);
    group.add(head);

    // 8 tentacles radiating outward and curving down
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);

      // Base segment
      const baseGeom = new THREE.BoxGeometry(s * 0.06, s * 0.06, s * 0.30);
      const base = new THREE.Mesh(baseGeom, tentMat);
      base.position.set(dx * s * 0.20, -s * 0.10, dz * s * 0.20);
      base.rotation.y = -angle;
      base.rotation.x = 0.6; // curve downward
      group.add(base);

      // Tip segment (thinner, further out)
      const tipGeom = new THREE.BoxGeometry(s * 0.04, s * 0.04, s * 0.22);
      const tip = new THREE.Mesh(tipGeom, tentMat);
      tip.position.set(dx * s * 0.38, -s * 0.28, dz * s * 0.38);
      tip.rotation.y = -angle;
      tip.rotation.x = 1.0;
      group.add(tip);
    }

    // Eyes on front of head
    const eyeWhiteMat = this._mat(0xffffff);
    const pupilMat = this._mat(0x111111);
    for (const side of [-1, 1]) {
      const eyeGeom = new THREE.SphereGeometry(s * 0.09, 5, 4);
      const eye = new THREE.Mesh(eyeGeom, eyeWhiteMat);
      eye.position.set(s * 0.20, s * 0.15, side * s * 0.15);
      group.add(eye);

      const pGeom = new THREE.SphereGeometry(s * 0.05, 4, 3);
      const pupil = new THREE.Mesh(pGeom, pupilMat);
      pupil.position.set(s * 0.26, s * 0.15, side * s * 0.17);
      group.add(pupil);
    }

    return group;
  }

  // ---------------------------------------------------------------------------
  // Crab
  // ---------------------------------------------------------------------------

  createCrab(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const legMat = this._mat(this._darken(color, 0.7));

    // Wide flat body
    const bodyGeom = new THREE.BoxGeometry(s * 0.50, s * 0.14, s * 0.65);
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    group.add(body);

    // 2 large claws (each claw = arm + pincer pair)
    for (const side of [-1, 1]) {
      // Arm
      const armGeom = new THREE.BoxGeometry(s * 0.25, s * 0.08, s * 0.08);
      const arm = new THREE.Mesh(armGeom, bodyMat);
      arm.position.set(s * 0.25, s * 0.02, side * s * 0.30);
      arm.rotation.y = side * 0.4;
      group.add(arm);

      // Upper pincer
      const upperGeom = new THREE.BoxGeometry(s * 0.14, s * 0.05, s * 0.06);
      const upper = new THREE.Mesh(upperGeom, legMat);
      upper.position.set(s * 0.45, s * 0.04, side * s * 0.38);
      upper.rotation.y = side * 0.3;
      group.add(upper);

      // Lower pincer
      const lowerGeom = new THREE.BoxGeometry(s * 0.12, s * 0.04, s * 0.05);
      const lower = new THREE.Mesh(lowerGeom, legMat);
      lower.position.set(s * 0.44, -s * 0.02, side * s * 0.37);
      lower.rotation.y = side * 0.3;
      group.add(lower);
    }

    // 4 pairs of legs on sides
    for (let i = 0; i < 4; i++) {
      const xOff = s * (0.10 - i * 0.10);
      for (const side of [-1, 1]) {
        const legGeom = new THREE.BoxGeometry(s * 0.04, s * 0.04, s * 0.22);
        const leg = new THREE.Mesh(legGeom, legMat);
        leg.position.set(xOff, -s * 0.06, side * s * 0.42);
        leg.rotation.x = side * 0.3;
        leg.rotation.y = (i - 1.5) * 0.15;
        group.add(leg);
      }
    }

    // Eyes on stalks
    const eyeWhiteMat = this._mat(0xffffff);
    const pupilMat = this._mat(0x111111);
    for (const side of [-1, 1]) {
      // Stalk
      const stalkGeom = new THREE.CylinderGeometry(s * 0.02, s * 0.02, s * 0.12, 4);
      const stalk = new THREE.Mesh(stalkGeom, legMat);
      stalk.position.set(s * 0.20, s * 0.12, side * s * 0.12);
      group.add(stalk);

      // Eye ball
      const eyeGeom = new THREE.SphereGeometry(s * 0.05, 5, 4);
      const eye = new THREE.Mesh(eyeGeom, eyeWhiteMat);
      eye.position.set(s * 0.20, s * 0.20, side * s * 0.12);
      group.add(eye);

      const pGeom = new THREE.SphereGeometry(s * 0.03, 4, 3);
      const pupil = new THREE.Mesh(pGeom, pupilMat);
      pupil.position.set(s * 0.24, s * 0.21, side * s * 0.12);
      group.add(pupil);
    }

    return group;
  }

  // ---------------------------------------------------------------------------
  // Sea urchin
  // ---------------------------------------------------------------------------

  createUrchin(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const spikeMat = this._mat(this._darken(color, 0.5));

    // Sphere body
    const bodyGeom = new THREE.SphereGeometry(s * 0.25, 6, 5);
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    group.add(body);

    // Spikes radiating outward (CylinderGeometry)
    const spikePositions = this._spherePoints(18, s * 0.25);
    for (const p of spikePositions) {
      const spikeGeom = new THREE.CylinderGeometry(s * 0.01, s * 0.015, s * 0.18, 3);
      const spike = new THREE.Mesh(spikeGeom, spikeMat);

      // Position at surface
      spike.position.set(p.x, p.y, p.z);

      // Orient outward from center
      spike.lookAt(p.x * 2, p.y * 2, p.z * 2);
      spike.rotateX(Math.PI / 2);

      group.add(spike);
    }

    return group;
  }

  // ---------------------------------------------------------------------------
  // Starfish
  // ---------------------------------------------------------------------------

  createStarfish(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const underMat = this._mat(this._lighten(color, 0.3));

    // Center disk
    const centerGeom = new THREE.CylinderGeometry(s * 0.12, s * 0.14, s * 0.04, 5);
    const center = new THREE.Mesh(centerGeom, bodyMat);
    group.add(center);

    // 5 arms radiating from center
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);

      // Arm base (wider)
      const baseGeom = new THREE.BoxGeometry(s * 0.12, s * 0.04, s * 0.22);
      const base = new THREE.Mesh(baseGeom, bodyMat);
      base.position.set(dx * s * 0.18, 0, dz * s * 0.18);
      base.rotation.y = -angle + Math.PI / 2;
      group.add(base);

      // Arm tip (tapered)
      const tipGeom = new THREE.BoxGeometry(s * 0.07, s * 0.03, s * 0.16);
      const tip = new THREE.Mesh(tipGeom, bodyMat);
      tip.position.set(dx * s * 0.36, 0, dz * s * 0.36);
      tip.rotation.y = -angle + Math.PI / 2;
      group.add(tip);

      // Underside marking
      const uGeom = new THREE.BoxGeometry(s * 0.08, s * 0.01, s * 0.18);
      const under = new THREE.Mesh(uGeom, underMat);
      under.position.set(dx * s * 0.18, -s * 0.025, dz * s * 0.18);
      under.rotation.y = -angle + Math.PI / 2;
      group.add(under);
    }

    return group;
  }

  // ---------------------------------------------------------------------------
  // Shell (top shell / turban shell)
  // ---------------------------------------------------------------------------

  createShell(color: number, size: number): THREE.Group {
    const s = size;
    const group = new THREE.Group();
    const bodyMat = this._mat(color);
    const stripeMat = this._mat(this._darken(color, 0.6));

    // Cone body (spiral shape approximation)
    const coneGeom = new THREE.ConeGeometry(s * 0.22, s * 0.40, 7);
    const cone = new THREE.Mesh(coneGeom, bodyMat);
    cone.rotation.z = 0.2; // slightly tilted
    group.add(cone);

    // Base ring (flat bottom where shell sits)
    const baseGeom = new THREE.CylinderGeometry(s * 0.22, s * 0.24, s * 0.05, 7);
    const base = new THREE.Mesh(baseGeom, stripeMat);
    base.position.set(0, -s * 0.19, 0);
    group.add(base);

    // Spiral stripe (decorative ring around cone)
    const ringGeom = new THREE.CylinderGeometry(s * 0.18, s * 0.20, s * 0.03, 6);
    const ring = new THREE.Mesh(ringGeom, stripeMat);
    ring.position.set(0, -s * 0.05, 0);
    ring.rotation.z = 0.2;
    group.add(ring);

    // Second stripe
    const ring2Geom = new THREE.CylinderGeometry(s * 0.12, s * 0.14, s * 0.03, 6);
    const ring2 = new THREE.Mesh(ring2Geom, stripeMat);
    ring2.position.set(0, s * 0.08, 0);
    ring2.rotation.z = 0.2;
    group.add(ring2);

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

  /** Create a flat-shading MeshLambertMaterial. */
  private _mat(color: number): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ color, flatShading: true });
  }

  /** Darken a color by a scalar factor (0–1). */
  private _darken(color: number, factor: number): number {
    return Math.floor(new THREE.Color(color).multiplyScalar(factor).getHex());
  }

  /** Lighten a color by lerping toward white. */
  private _lighten(color: number, amount: number): number {
    return new THREE.Color(color).lerp(new THREE.Color(0xdddddd), amount).getHex();
  }

  /** Add a pair of eyes (white + black pupil) at given position. */
  private _addEyes(
    group: THREE.Group,
    s: number,
    x: number,
    y: number,
    zOffset: number,
    eyeR = 0.07,
    pupilR = 0.04,
  ): void {
    const eyeWhiteMat = this._mat(0xffffff);
    const pupilMat = this._mat(0x111111);

    for (const side of [-1, 1]) {
      const eyeGeom = new THREE.SphereGeometry(s * eyeR, 5, 4);
      const eye = new THREE.Mesh(eyeGeom, eyeWhiteMat);
      eye.position.set(x, y, side * zOffset);
      group.add(eye);

      const pupilGeom = new THREE.SphereGeometry(s * pupilR, 4, 3);
      const pupil = new THREE.Mesh(pupilGeom, pupilMat);
      pupil.position.set(x + s * 0.04, y, side * (zOffset + s * 0.03));
      group.add(pupil);
    }
  }

  /** Generate roughly-evenly-distributed points on a sphere surface. */
  private _spherePoints(count: number, radius: number): THREE.Vector3[] {
    const points: THREE.Vector3[] = [];
    const phi = Math.PI * (Math.sqrt(5) - 1); // golden angle
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2; // y from 1 to -1
      const r = Math.sqrt(1 - y * y);
      const theta = phi * i;
      points.push(new THREE.Vector3(
        Math.cos(theta) * r * radius,
        y * radius,
        Math.sin(theta) * r * radius,
      ));
    }
    return points;
  }
}
