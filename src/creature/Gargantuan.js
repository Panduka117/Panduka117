import * as THREE from 'three';

// =====================================================================
//  Gargantuan - the creature's body and animation.
// ---------------------------------------------------------------------
//  Built to the design sheet: a heavy hunched biped covered in
//  frost-pale stone scales, with crystalline dorsal spines, layered
//  chest plates, huge clawed hands and a spiked tail.
//
//  EVERYTHING IS BUILT AT HEIGHT 1.0 and then scaled by the real
//  height. That is why changing CREATURE.height from 5 to 15 works
//  without touching a single number in this file - reach, stride and
//  hit boxes are all expressed as fractions of the body.
//
//  The parts are nested (torso -> neck -> head -> jaw) so that rotating
//  the neck carries the head and jaw with it automatically. That is
//  what makes animation manageable without a skeleton.
// =====================================================================

const STONE   = 0xb7c2c9; // frost-pale scale
const STONE_D = 0x78848c; // shadowed underside
const CREVICE = 0x3f484f; // deep between the plates
const CRYSTAL = 0xd6e9f5; // dorsal spines
const GLOW    = 0x63d2ff; // exposed flesh in the gaps - the weak point
const CLAW    = 0xe8eef2;

// How high the hips sit, in model units where the whole animal is 1.0
// tall. This must equal the leg chain's total drop or the feet will not
// touch the ground:  0.06 + 0.27 + 0.21*cos(0.45) + 0.06
const HIP_HEIGHT = 0.58;
const MAW     = 0x2a1d22;

export class Gargantuan {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);

    this._mats = {
      stone:   new THREE.MeshStandardMaterial({ color: STONE,   roughness: 0.92, metalness: 0.05 }),
      stoneD:  new THREE.MeshStandardMaterial({ color: STONE_D, roughness: 0.95 }),
      crevice: new THREE.MeshStandardMaterial({ color: CREVICE, roughness: 1.0 }),
      crystal: new THREE.MeshStandardMaterial({ color: CRYSTAL, roughness: 0.35, metalness: 0.15 }),
      glow:    new THREE.MeshStandardMaterial({
                 color: 0x0a1a22, emissive: GLOW, emissiveIntensity: 1.5, roughness: 0.8 }),
      claw:    new THREE.MeshStandardMaterial({ color: CLAW, roughness: 0.3, metalness: 0.2 }),
      maw:     new THREE.MeshStandardMaterial({ color: MAW, roughness: 1.0 }),
    };

    // Every material that should flash white when struck.
    this._flashable = [this._mats.stone, this._mats.stoneD, this._mats.crystal];
    this._baseColors = this._flashable.map(m => m.color.clone());

    this._build();

    this.walkPhase = 0;
    this.breathPhase = 0;
    this.flash = 0;
  }

  _box(parent, x, y, z, sx, sy, sz, mat, rot = null) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  _spike(parent, x, y, z, radius, len, mat, rot = null) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(radius, len, 5), mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  _build() {
    const M = this._mats;

    // ---- BODY PIVOT ----------------------------------------------
    // Everything above the feet hangs off this, so the whole animal can
    // lean, bob and topple as one.
    this.bodyPivot = new THREE.Group();
    // This height is NOT arbitrary. It must equal the total drop of the
    // leg chain below, or the creature stands with its feet buried in
    // the ground (or floating above it):
    //     hip offset 0.06 + thigh 0.27 + shin 0.21*cos(0.45) + foot 0.06
    this.bodyPivot.position.y = HIP_HEIGHT;
    this.root.add(this.bodyPivot);

    // ---- TORSO ---------------------------------------------------
    // Hunched forward, so the shoulders sit ahead of the hips.
    this.torso = new THREE.Group();
    // Hunched well forward, so the mass hangs over the legs and the
    // tail reads as a counterweight. An upright body looks like a man
    // in a suit; this is what makes it read as an animal.
    this.torso.rotation.x = 0.42;
    this.bodyPivot.add(this.torso);

    this._box(this.torso, 0, 0.02, -0.06, 0.44, 0.34, 0.44, M.stone);  // chest
    this._box(this.torso, 0, -0.06, 0.17, 0.36, 0.29, 0.24, M.stoneD); // belly / hips

    // Layered chest plates - the armour called out on the sheet. Each
    // sits slightly proud of the one below, so the silhouette reads as
    // overlapping slabs rather than one smooth block.
    for (let i = 0; i < 4; i++) {
      const w = 0.38 - i * 0.036;
      this._box(this.torso, 0, 0.13 - i * 0.080, -0.23 + i * 0.014,
                w, 0.062, 0.11, M.stone, [0.22, 0, 0]);
    }

    // Shoulder masses - broad, to give the strong silhouette the brief
    // asks for. These are the widest point of the animal.
    this._box(this.torso, -0.25, 0.11, -0.12, 0.17, 0.19, 0.21, M.stone);
    this._box(this.torso,  0.25, 0.11, -0.12, 0.17, 0.19, 0.21, M.stone);
    this._spike(this.torso, -0.30, 0.20, -0.12, 0.05, 0.16, M.crystal, [0, 0,  0.7]);
    this._spike(this.torso,  0.30, 0.20, -0.12, 0.05, 0.16, M.crystal, [0, 0, -0.7]);

    // ---- DORSAL SPINES + THE GLOWING GAPS ------------------------
    // The gaps are the weak point, and they are lit so the player can
    // find them by looking rather than by trial and error.
    this.dorsal = new THREE.Group();
    this.torso.add(this.dorsal);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const z = -0.20 + t * 0.42;
      const h = 0.20 - Math.abs(t - 0.35) * 0.14;
      this._spike(this.dorsal, 0, 0.17 + h * 0.4, z, 0.055, h, M.crystal, [-0.2, 0, 0]);
      if (i < 4) {
        this._box(this.dorsal, 0, 0.15, z + 0.052, 0.10, 0.05, 0.035, M.glow);
      }
    }

    // ---- NECK / HEAD / JAW ---------------------------------------
    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.14, -0.22);
    // Cancels most of the torso hunch so the head is level, but leaves
    // it thrust FORWARD of the shoulders rather than sitting on top of
    // them - the difference between a predator and a statue.
    this.neck.rotation.x = -0.52;
    this.torso.add(this.neck);
    this._box(this.neck, 0, 0.02, -0.09, 0.20, 0.19, 0.22, M.stoneD);
    this._box(this.neck, 0, 0.12, -0.06, 0.17, 0.07, 0.16, M.stone, [0.2, 0, 0]);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.04, -0.22);
    this.neck.add(this.head);

    this._box(this.head, 0, 0.01, -0.07, 0.22, 0.19, 0.28, M.stone);   // skull
    this._box(this.head, 0, -0.02, -0.24, 0.16, 0.12, 0.14, M.stoneD); // snout
    // Brow ridge and horns.
    this._box(this.head, 0, 0.11, -0.11, 0.23, 0.06, 0.16, M.stone, [0.12, 0, 0]);
    this._spike(this.head, -0.08, 0.14, -0.03, 0.035, 0.16, M.crystal, [-0.5, 0, -0.35]);
    this._spike(this.head,  0.08, 0.14, -0.03, 0.035, 0.16, M.crystal, [-0.5, 0,  0.35]);
    // Eyes.
    this._box(this.head, -0.075, 0.04, -0.16, 0.035, 0.03, 0.03, M.glow);
    this._box(this.head,  0.075, 0.04, -0.16, 0.035, 0.03, 0.03, M.glow);

    // Upper teeth.
    for (let i = 0; i < 5; i++) {
      const x = -0.05 + i * 0.025;
      this._spike(this.head, x, -0.055, -0.20, 0.011, 0.045, M.claw, [Math.PI, 0, 0]);
    }

    // Hinged lower jaw.
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -0.05, -0.07);
    this.head.add(this.jaw);
    this._box(this.jaw, 0, -0.02, -0.09, 0.14, 0.055, 0.20, M.stoneD);
    this._box(this.jaw, 0, 0.01, -0.09, 0.11, 0.03, 0.18, M.maw);
    for (let i = 0; i < 5; i++) {
      const x = -0.05 + i * 0.025;
      this._spike(this.jaw, x, 0.03, -0.15, 0.010, 0.04, M.claw);
    }

    // ---- ARMS ----------------------------------------------------
    this.arms = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.20, 0.06, -0.10);
      shoulder.rotation.x = 0.5;
      this.torso.add(shoulder);

      this._box(shoulder, 0, -0.09, 0, 0.09, 0.20, 0.10, M.stone);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.19, 0);
      elbow.rotation.x = -0.9;
      shoulder.add(elbow);
      this._box(elbow, 0, -0.08, 0, 0.075, 0.17, 0.085, M.stoneD);

      // Hand and the gigantic claws from the sheet.
      const hand = new THREE.Group();
      hand.position.set(0, -0.17, 0);
      elbow.add(hand);
      this._box(hand, 0, -0.03, 0, 0.08, 0.07, 0.08, M.stone);
      for (let i = 0; i < 3; i++) {
        this._spike(hand, -0.028 + i * 0.028, -0.10, -0.01,
                    0.016, 0.12, M.claw, [Math.PI - 0.25, 0, 0]);
      }
      this.arms.push({ shoulder, elbow, hand, side });
    }

    // ---- LEGS ----------------------------------------------------
    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.16, -0.06, 0.10);
      this.bodyPivot.add(hip);

      this._box(hip, 0, -0.13, -0.01, 0.21, 0.30, 0.25, M.stone);  // thigh

      const knee = new THREE.Group();
      knee.position.set(0, -0.27, 0);
      knee.rotation.x = 0.45;
      hip.add(knee);
      this._box(knee, 0, -0.10, 0, 0.16, 0.24, 0.17, M.stoneD);    // shin

      const ankle = new THREE.Group();
      ankle.position.set(0, -0.21, 0);
      ankle.rotation.x = -0.45;
      knee.add(ankle);
      this._box(ankle, 0, -0.03, -0.05, 0.18, 0.07, 0.22, M.stone); // foot
      for (let i = 0; i < 3; i++) {
        this._spike(ankle, -0.04 + i * 0.04, -0.04, -0.13,
                    0.017, 0.08, M.claw, [-Math.PI / 2, 0, 0]);
      }
      this.legs.push({ hip, knee, ankle, side });
    }

    // ---- TAIL ----------------------------------------------------
    // A chain of shrinking segments. Each is a child of the one before,
    // so a small rotation on each accumulates into a smooth whip.
    this.tailSegments = [];
    let parent = this.bodyPivot;
    let width = 0.22;
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0.02 : 0, i === 0 ? 0.20 : 0.135);
      parent.add(seg);

      this._box(seg, 0, 0, 0.07, width, width * 0.85, 0.15, i % 2 ? M.stone : M.stoneD);
      if (i > 1) {
        this._spike(seg, 0, width * 0.55, 0.06, 0.035, 0.13, M.crystal, [-0.3, 0, 0]);
      }
      this.tailSegments.push(seg);
      parent = seg;
      width *= 0.86;
    }
    // The spiked club at the tip.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this._spike(parent, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.13,
                  0.028, 0.14, M.crystal, [-Math.PI / 2 + Math.sin(a) * 0.4,
                                           0, Math.cos(a) * 0.4]);
    }
  }

  // ------------------------------------------------------------------
  //  Hit flash - the whole body blanches for an instant when struck.
  // ------------------------------------------------------------------
  hitFlash() { this.flash = 1; }

  _applyFlash() {
    const t = this.flash;
    for (let i = 0; i < this._flashable.length; i++) {
      const base = this._baseColors[i];
      this._flashable[i].color.copy(base).lerp(new THREE.Color(0xffffff), t * 0.85);
    }
  }

  // ------------------------------------------------------------------
  //  Animation. Driven entirely by what the state machine reports, so
  //  this file never needs to know the rules of the fight.
  // ------------------------------------------------------------------
  update(dt, {
    speed = 0, roar = 0, attack = 0, flinch = 0, death = 0, scale = 1,
  } = {}) {
    const M = this._mats;

    // --- Breathing, always present, even when standing still ---
    this.breathPhase += dt * 1.5;
    const breath = Math.sin(this.breathPhase) * 0.02;
    this.torso.scale.set(1 + breath, 1 + breath * 0.7, 1);

    // --- Walk cycle. Stride length scales with the body, so a bigger
    //     creature takes correspondingly bigger steps. ---
    const strideRate = speed / (scale * 1.1);
    this.walkPhase += dt * strideRate * 2.4;
    const stride = Math.min(speed / 4, 1);

    for (const leg of this.legs) {
      const phase = this.walkPhase + (leg.side > 0 ? Math.PI : 0);
      leg.hip.rotation.x = Math.sin(phase) * 0.55 * stride;
      // The knee only bends on the forward half of the step, which is
      // what stops the walk looking like a pendulum.
      leg.knee.rotation.x = 0.45 + Math.max(0, Math.cos(phase)) * 0.55 * stride;
      leg.ankle.rotation.x = -0.45 - Math.sin(phase) * 0.2 * stride;
    }
    // Body bobs twice per stride and rolls with the leading leg.
    this.bodyPivot.position.y = HIP_HEIGHT + Math.abs(Math.sin(this.walkPhase)) * 0.03 * stride;
    this.bodyPivot.rotation.z = Math.sin(this.walkPhase) * 0.05 * stride;

    // Arms counter-swing.
    for (const arm of this.arms) {
      const phase = this.walkPhase + (arm.side > 0 ? 0 : Math.PI);
      arm.shoulder.rotation.x = 0.5 + Math.sin(phase) * 0.3 * stride;
    }

    // --- Tail: a travelling wave down the chain ---
    for (let i = 0; i < this.tailSegments.length; i++) {
      const seg = this.tailSegments[i];
      const lag = i * 0.45;
      seg.rotation.y = Math.sin(this.walkPhase * 0.8 - lag) * (0.09 + stride * 0.07);
      // Angle down sharply at the root, then run nearly straight. A
      // constant bend on every segment compounds into a scorpion arch.
      seg.rotation.x = i === 0 ? 0.24 : 0.012 + Math.sin(this.breathPhase - lag) * 0.015;
    }

    // --- Roar: head up, jaw wide, chest out ---
    const jawOpen = Math.max(roar, attack * 0.7);
    this.jaw.rotation.x = jawOpen * 0.55;
    this.neck.rotation.x = -0.45 - roar * 0.5 + attack * 0.25;
    this.torso.rotation.x = 0.30 - roar * 0.18;

    // --- Attack: lunge forward and sweep the right claw across ---
    if (attack > 0) {
      const a = this.arms[1];
      a.shoulder.rotation.x = 0.5 - attack * 2.1;
      a.shoulder.rotation.z = attack * 0.9;
      a.elbow.rotation.x = -0.9 + attack * 0.7;
      this.bodyPivot.rotation.y = attack * 0.45;
    } else {
      this.bodyPivot.rotation.y = 0;
      this.arms[1].shoulder.rotation.z = 0;
      this.arms[1].elbow.rotation.x = -0.9;
    }

    // --- Flinch: a sharp jolt backwards ---
    if (flinch > 0) {
      this.bodyPivot.rotation.x = -flinch * 0.18;
      this.bodyPivot.position.z = flinch * 0.05;
    } else {
      this.bodyPivot.rotation.x = 0;
      this.bodyPivot.position.z = 0;
    }

    // --- Death: topple sideways and settle ---
    if (death > 0) {
      const d = Math.min(1, death);
      // Ease out, so it falls fast then thumps to a halt.
      const e = 1 - Math.pow(1 - d, 3);
      this.root.rotation.z = e * 1.30;
      this.root.rotation.x = e * 0.18;
      // The hips must drop as it rolls, or the carcass ends up lying on
      // its side still propped at standing height, hovering off the road.
      this.bodyPivot.position.y = HIP_HEIGHT * (1 - e * 0.52);
      // Legs and tail relax out of their standing pose.
      for (const leg of this.legs) {
        leg.hip.rotation.x = e * 0.5;
        leg.knee.rotation.x = 0.45 + e * 0.7;
      }
      for (let i = 0; i < this.tailSegments.length; i++) {
        this.tailSegments[i].rotation.y = Math.sin(i * 0.6) * e * 0.16;
      }
      // The light goes out of it.
      M.glow.emissiveIntensity = 1.5 * (1 - d);
      this.jaw.rotation.x = 0.35 * (1 - d * 0.4);
    }

    // --- Hit flash decay ---
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 6);
      this._applyFlash();
    }
  }

  dispose() { this.root.parent?.remove(this.root); }
}
