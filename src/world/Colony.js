import * as THREE from 'three';
import { WORLD } from '../config.js';
import { MAT } from './Materials.js';

// =====================================================================
//  Colony - builds the level.
// ---------------------------------------------------------------------
//  LAYOUT (looking down from above; the player spawns at the bottom
//  and faces "north", which is the -Z direction):
//
//        -Z  ============ PERIMETER WALL ============
//            |                                      |
//            |        [ OPEN PLAZA - the future     |
//            |          creature encounter area ]   |
//            |                                      |
//            |  [ HABITAT      ]  ||  [ WORKSHOP ]  |
//            |  [ BLOCK        ]  ||                |
//            |                    ||  [ STORE  ]    |
//            |   ==== MILITARY CHECKPOINT ====      |
//            |                    ||                |
//            |                 [SPAWN]              |
//        +Z  ======================================
// =====================================================================

export class Colony {
  constructor(scene, collisionWorld, quality) {
    this.scene = scene;
    this.collision = collisionWorld;
    this.quality = quality || { shadowMapSize: 2048, shadows: true };

    // Every solid box is merged into as few draw calls as possible by
    // reusing geometry; this keeps the frame rate high on laptops.
    this._boxGeo = new THREE.BoxGeometry(1, 1, 1);
  }

  build() {
    this._buildLighting();
    this._buildGround();
    this._buildRoad();
    this._buildPerimeter();
    this._buildHabitatBlock();
    this._buildOutbuildings();
    this._buildCheckpoint();
    this._buildProps();
  }

  // ------------------------------------------------------------------
  //  Helper: create a box that is both VISIBLE and SOLID.
  //  x,y,z is the CENTRE of the box. y=0 is the ground.
  // ------------------------------------------------------------------
  _box(x, y, z, sx, sy, sz, material, { solid = true, rotY = 0 } = {}) {
    const mesh = new THREE.Mesh(this._boxGeo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Rotated boxes would need a rotated collider, which our simple
    // collision system does not support. We use an axis-aligned box
    // big enough to cover the rotated shape instead.
    if (solid) {
      if (rotY === 0) {
        this.collision.addBoxFromCenter(x, y, z, sx, sy, sz);
      } else {
        const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY));
        this.collision.addBoxFromCenter(
          x, y, z, sx * c + sz * s, sy, sx * s + sz * c
        );
      }
    }
    return mesh;
  }

  // A box that you can see but walk straight through (decals, signs, glow strips).
  _decor(x, y, z, sx, sy, sz, material, rotY = 0) {
    return this._box(x, y, z, sx, sy, sz, material, { solid: false, rotY });
  }

  // ==================================================================
  //  LIGHTING - does most of the "atmosphere" work.
  // ==================================================================
  _buildLighting() {
    // The alien sun. Kept low in the sky so buildings throw long
    // shadows and read as strong silhouettes.
    const sun = new THREE.DirectionalLight(WORLD.sunColor, WORLD.sunIntensity);
    sun.position.set(WORLD.sunPosition.x, WORLD.sunPosition.y, WORLD.sunPosition.z);
    sun.castShadow = this.quality.shadows;
    const sm = this.quality.shadowMapSize;
    sun.shadow.mapSize.set(sm, sm);

    // The shadow camera is the box within which shadows are calculated.
    // It must cover the playable area or shadows will pop in and out.
    const d = 65;
    sun.shadow.camera.left   = -d;
    sun.shadow.camera.right  =  d;
    sun.shadow.camera.top    =  d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near   = 1;
    sun.shadow.camera.far    = 200;
    // Shadow "acne" is the stripy moire that appears on surfaces lit at
    // a grazing angle, where the shadow map cannot decide whether a
    // pixel is in light or shade. normalBias nudges the lookup along
    // the surface normal and is the effective cure; too much of it and
    // shadows visibly detach from their objects, so it is kept modest.
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    this.scene.add(sun);
    this.sun = sun;

    // Sky/ground bounce light. Without this, shadowed faces are pure
    // black and the scene looks like a cheap render.
    const hemi = new THREE.HemisphereLight(
      WORLD.ambientSkyColor, WORLD.ambientGroundColor, WORLD.ambientIntensity
    );
    this.scene.add(hemi);
  }

  // ==================================================================
  //  GROUND
  // ==================================================================
  _buildGround() {
    // The floor is handled as a special case in the collision code
    // (anything at or below y=0 is standing on the ground), so this
    // mesh is purely visual.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      MAT.terrain
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Scattered rock formations outside the colony, to break up the
    // horizon and make the world feel like a planet rather than a box.
    const rockMat = MAT.terrain;
    const rng = mulberry32(20250818); // fixed seed = same layout every time
    for (let i = 0; i < 40; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = 55 + rng() * 90;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const h = 4 + rng() * 16;
      const w = 6 + rng() * 14;
      this._box(x, h / 2, z, w, h, w * (0.6 + rng() * 0.8), rockMat,
                { solid: false, rotY: rng() * Math.PI });
    }
  }

  // ==================================================================
  //  ROAD - runs north/south through the middle of the colony.
  // ==================================================================
  _buildRoad() {
    const roadY = 0.02; // a hair above the ground to avoid z-fighting
    this._decor(0, roadY, 0, 9, 0.04, 78, MAT.road);

    // Centre line dashes.
    for (let z = -34; z <= 34; z += 6) {
      this._decor(0, roadY + 0.01, z, 0.35, 0.04, 2.6, MAT.roadLine);
    }

    // Kerbs down each side.
    this._decor(-4.7, 0.12, 0, 0.5, 0.24, 78, MAT.concrete);
    this._decor( 4.7, 0.12, 0, 0.5, 0.24, 78, MAT.concrete);

    // A side road heading west towards the habitat block.
    this._decor(-14, roadY, -8, 20, 0.04, 6, MAT.road);
  }

  // ==================================================================
  //  PERIMETER - keeps the player inside the playable area.
  // ==================================================================
  _buildPerimeter() {
    const H = 7, T = 1.2, EXT = 40;

    // North wall has a gap where the road continues, filled by a blast
    // door so the area still reads as sealed.
    //
    // The three pieces must MEET, not overlap. Two coplanar faces at
    // the same depth make the graphics card flip between them pixel by
    // pixel, which shows up as a shimmering striped mess (z-fighting).
    //
    //   door spans x -4.5 .. 4.5   (9 wide, centred on the road)
    //   each wing spans 4.5 .. 40  (35.5 wide, centred at 22.25)
    const DOOR = 9;
    const wing = EXT - DOOR / 2;               // 35.5
    const wingC = DOOR / 2 + wing / 2;         // 22.25
    this._box(-wingC, H / 2, -EXT, wing, H, T, MAT.hullDark);
    this._box( wingC, H / 2, -EXT, wing, H, T, MAT.hullDark);
    this._box(  0,    H / 2, -EXT, DOOR, H, T, MAT.hullMid); // blast door
    this._decor(0, 4.2, -EXT + 0.7, 6.5, 0.3, 0.1, MAT.glowRed);

    // South, east, west walls.
    this._box(0,  H / 2,  EXT, 80, H, T, MAT.hullDark);
    this._box(-EXT, H / 2, 0, T, H, 80, MAT.hullDark);
    this._box( EXT, H / 2, 0, T, H, 80, MAT.hullDark);

    // Support buttresses, for silhouette interest along the walls.
    for (let z = -34; z <= 34; z += 12) {
      this._box(-EXT + 1.4, 2.5, z, 1.6, 5, 2.4, MAT.hullMid);
      this._box( EXT - 1.4, 2.5, z, 1.6, 5, 2.4, MAT.hullMid);
    }
  }

  // ==================================================================
  //  HABITAT BLOCK - the main colony building, west side.
  // ==================================================================
  _buildHabitatBlock() {
    const bx = -18, bz = -10;

    // Main mass.
    this._box(bx, 6, bz, 20, 12, 18, MAT.hullLight);
    // Stepped upper storey gives it a recognisable outline.
    this._box(bx - 3, 14, bz - 2, 12, 4, 11, MAT.hullMid);
    // Roof housing.
    this._box(bx - 3, 17.5, bz - 2, 5, 3, 5, MAT.hullDark);

    // Window bands on the east face (the side the player approaches).
    for (let i = 0; i < 3; i++) {
      this._decor(bx + 10.1, 3.5 + i * 4, bz, 0.15, 1.4, 14, MAT.glass);
    }
    // Glowing trim, the classic sci-fi "this building has power" cue.
    this._decor(bx + 10.15, 1.2, bz, 0.1, 0.22, 15, MAT.glowTeal);

    // Entrance: recessed doorway with a lit frame.
    this._box(bx + 10.3, 1.6, bz + 6, 0.6, 3.2, 4, MAT.hullDark);
    this._decor(bx + 10.65, 1.6, bz + 6, 0.1, 2.6, 3.2, MAT.glowAmber);

    // Loading ramp / dock.
    this._box(bx + 12.5, 0.4, bz + 6, 4, 0.8, 5, MAT.concrete);

    // External stair tower for vertical silhouette.
    this._box(bx - 11.5, 5, bz + 5, 3, 10, 3, MAT.hullDark);
  }

  // ==================================================================
  //  OUTBUILDINGS - smaller structures, east side.
  // ==================================================================
  _buildOutbuildings() {
    // Workshop.
    this._box(16, 3.5, -6, 12, 7, 10, MAT.hullMid);
    this._box(16, 7.6, -6, 12.6, 1.2, 10.6, MAT.hullDark); // roof lip
    this._decor(9.9, 2.2, -6, 0.15, 0.25, 8, MAT.glowTeal);
    this._box(9.7, 1.6, -3.5, 0.5, 3.2, 3, MAT.hullDark);  // door

    // Storage shed.
    this._box(17, 2.5, -22, 9, 5, 8, MAT.rustMetal);
    this._decor(12.6, 2.5, -22, 0.15, 3, 3, MAT.hazardOrange);

    // Power substation with humming transformers.
    this._box(20, 2, 8, 7, 4, 7, MAT.hullDark);
    this._box(20, 4.6, 8, 5, 1.4, 5, MAT.hullMid);
    this._decor(20, 5.6, 8, 1.2, 0.6, 1.2, MAT.glowAmber);

    // Comms mast — the tallest thing in the colony, so it works as a
    // landmark the player can navigate by.
    this._box(26, 9, -14, 1.2, 18, 1.2, MAT.hullDark);
    this._box(26, 18.4, -14, 4, 0.4, 0.4, MAT.hullMid);
    this._box(26, 17.2, -14, 0.4, 0.4, 3.2, MAT.hullMid);
    this._decor(26, 18.9, -14, 0.5, 0.5, 0.5, MAT.glowRed);
  }

  // ==================================================================
  //  MILITARY CHECKPOINT - straddles the road, south of the colony.
  // ==================================================================
  _buildCheckpoint() {
    const cz = 12;

    // Guard posts either side of the road.
    this._box(-7.5, 1.8, cz, 4, 3.6, 4, MAT.militaryGreen);
    this._box(-7.5, 3.8, cz, 4.6, 0.4, 4.6, MAT.hullDark);
    this._decor(-5.4, 2.2, cz, 0.15, 1.2, 2.4, MAT.glass);

    this._box(7.5, 1.8, cz, 4, 3.6, 4, MAT.militaryGreen);
    this._box(7.5, 3.8, cz, 4.6, 0.4, 4.6, MAT.hullDark);
    this._decor(5.4, 2.2, cz, 0.15, 1.2, 2.4, MAT.glass);

    // Overhead gantry spanning the road.
    this._box(0, 6.2, cz, 20, 0.8, 1.6, MAT.hullDark);
    this._decor(0, 5.7, cz, 5, 0.35, 0.15, MAT.glowAmber);

    // Concrete blast barriers, staggered so you have to slalom through.
    // This is a classic level-design trick: it slows the player at the
    // gate, which makes the colony feel guarded.
    this._box(-3.2, 0.6, cz - 3, 3.5, 1.2, 1.0, MAT.concrete);
    this._box( 3.2, 0.6, cz + 3, 3.5, 1.2, 1.0, MAT.concrete);

    // Hazard striping on the road under the gate.
    for (let i = -4; i <= 4; i += 2) {
      this._decor(i, 0.05, cz, 1.0, 0.04, 3.5, MAT.hazardOrange, 0.4);
    }
  }

  // ==================================================================
  //  PROPS - crates, barrels, lamps, pipework.
  // ==================================================================
  _buildProps() {
    // --- Street lighting down the road ---
    for (let z = -30; z <= 30; z += 15) {
      this._lamp(-6.2, z);
      this._lamp( 6.2, z);
    }

    // --- Supply crates ---
    const crates = [
      [-6, -2, 0], [-6, -3.4, 0], [-7.3, -2.6, 0],   // stack near habitat
      [8.5, 4, 0], [9.9, 4, 0], [9.2, 4, 1.4],       // by the workshop
      [-9, 14, 0], [-10.4, 14, 0],                    // at the checkpoint
      [11, -20, 0], [12.5, -20.6, 0],                 // by the storage shed
    ];
    for (const [x, z, tier] of crates) {
      this._crate(x, z, tier);
    }
    // A double-stacked crate, for a bit of verticality to jump on.
    this._crate(-6, -2, 1);
    this._crate(9.2, 1.4, 1);

    // --- Fuel drums ---
    const drumGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.2, 10);
    const drums = [[13, 5], [13.9, 5.6], [13.2, 6.4], [-12, 16], [-11, 16.6]];
    for (const [x, z] of drums) {
      const m = new THREE.Mesh(drumGeo, MAT.hazardOrange);
      m.position.set(x, 0.6, z);
      m.castShadow = true; m.receiveShadow = true;
      this.scene.add(m);
      this.collision.addBoxFromCenter(x, 0.6, z, 0.9, 1.2, 0.9);
    }

    // --- Surface pipework running along the east side ---
    const pipeGeo = new THREE.CylinderGeometry(0.35, 0.35, 30, 8);
    for (let i = 0; i < 2; i++) {
      const pipe = new THREE.Mesh(pipeGeo, MAT.hullMid);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(29 + i * 0.9, 1.4, -5);
      pipe.castShadow = true;
      this.scene.add(pipe);
    }
    // Pipe supports.
    for (let z = -18; z <= 8; z += 6.5) {
      this._box(29.4, 0.7, z, 2.6, 1.4, 0.6, MAT.hullDark);
    }

    // --- Landing pad marking in the open plaza ---
    // This is where the creature encounter will happen in a later stage,
    // so it is deliberately left clear of obstacles.
    const padGeo = new THREE.RingGeometry(7, 8, 32);
    const pad = new THREE.Mesh(padGeo, MAT.hazardOrange);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.03, -28);
    this.scene.add(pad);
  }

  _lamp(x, z) {
    this._box(x, 2.6, z, 0.28, 5.2, 0.28, MAT.hullDark);
    this._box(x + (x < 0 ? 0.7 : -0.7), 5.15, z, 1.6, 0.25, 0.5, MAT.hullDark,
              { solid: false });
    this._decor(x + (x < 0 ? 1.3 : -1.3), 5.0, z, 0.9, 0.12, 0.4, MAT.glowAmber);
  }

  _crate(x, z, tier) {
    const s = 1.3;
    const y = s / 2 + tier * s;
    const mat = ((x + z) | 0) % 2 === 0 ? MAT.crate : MAT.crateAlt;
    this._box(x, y, z, s, s, s, mat);
    // Lid trim, so crates read as containers rather than plain cubes.
    this._decor(x, y + s / 2 + 0.02, z, s * 0.75, 0.06, s * 0.75, MAT.hullDark);
  }
}

// A tiny seeded random-number generator. Using a fixed seed means the
// scattered rocks appear in the SAME place every time you load the game,
// which matters when you are trying to reproduce a bug.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
