import * as THREE from 'three';
import { WEAPON } from '../config.js';

// =====================================================================
//  ViewModel - the rifle you see in your hands.
// ---------------------------------------------------------------------
//  Built from simple boxes to match the FALTO-1 reference: a long flat
//  angular receiver, a stubby barrel shroud, a boxy holo sight on top,
//  a magazine and grip below, and a glowing charge cell on the side.
//
//  RENDERED SEPARATELY, AND WHY:
//  The world is drawn with a wide 75-degree field of view, which is
//  right for a first-person game but badly distorts anything held
//  close to the eye — the gun looks enormous and its edges splay
//  outwards. Every commercial shooter solves this the same way: the
//  weapon lives in its own little scene with its own narrower camera,
//  drawn on top of the world afterwards.
//
//  That also fixes the classic bug where the barrel pokes through a
//  wall you are standing against, because the weapon's depth buffer is
//  cleared before it is drawn.
//
//  Three touches make a static model feel alive:
//    SWAY   - the gun lags slightly behind when you turn
//    BOB    - it rises and falls as you walk
//    RECOIL - it kicks back and up when fired, then returns
// =====================================================================

const HULL   = 0xb4bbc1; // light panel grey, as on the reference
const HULL_D = 0x51585e; // shadowed detail grey
const DARK   = 0x24282c; // near-black furniture
const GLOW   = 0x4fd6d0; // charge-cell teal

export class ViewModel {
  constructor(worldCamera, aspect) {
    this.worldCamera = worldCamera;

    // --- The weapon's private scene and camera ---
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      WEAPON.viewFov, aspect, 0.01, 6
    );

    // The weapon scene has no sun of its own, so it gets a small rig:
    // a key light from the upper left and a dim fill, which is enough
    // to make the panelled surfaces read.
    const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
    key.position.set(-0.6, 1.0, 0.7);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fd2e8, 1.1);
    rim.position.set(0.8, 0.2, -0.6);
    this.scene.add(rim);
    this.scene.add(new THREE.AmbientLight(0x6d7f8c, 1.5));

    this.group = new THREE.Group();
    this.group.position.set(
      WEAPON.viewPosition.x, WEAPON.viewPosition.y, WEAPON.viewPosition.z
    );
    this.group.scale.setScalar(WEAPON.viewScale);
    this.scene.add(this.group);

    this._build();

    // The muzzle light is the one part that must live in the WORLD, so
    // that firing actually illuminates the buildings around you.
    this.worldFlashLight = new THREE.PointLight(0xffc072, 0, 16, 2);
    this.worldFlashLight.position.set(0.2, -0.1, -0.7);
    worldCamera.add(this.worldFlashLight);

    // Animation state
    this.swayX = 0; this.swayY = 0;
    this.bobTimer = 0;
    this.kick = 0;        // how far back the gun is currently thrown
    this.reloadAnim = 0;  // 0 = ready, 1 = fully lowered
    this.flashTimer = 0;

    this._basePos = this.group.position.clone();
  }

  _mat(color, { emissive = false, rough = 0.55, metal = 0.35 } = {}) {
    if (emissive) {
      return new THREE.MeshStandardMaterial({
        color: 0x000000, emissive: color, emissiveIntensity: 1.7, roughness: 1,
      });
    }
    return new THREE.MeshStandardMaterial({
      color, roughness: rough, metalness: metal,
    });
  }

  // Add a box. x,y,z is its centre, in metres, relative to the gun.
  _box(x, y, z, sx, sy, sz, mat, rotZ = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z);
    m.rotation.z = rotZ;
    this.group.add(m);
    return m;
  }

  _build() {
    const hull   = this._mat(HULL);
    const hullD  = this._mat(HULL_D);
    const dark   = this._mat(DARK, { rough: 0.85, metal: 0.1 });
    const glow   = this._mat(GLOW, { emissive: true });

    // The gun points down -Z, the direction the camera looks.

    // --- Receiver: the long flat main body ---
    this._box(0, 0, -0.10, 0.075, 0.105, 0.52, hull);
    // Angled top deck, giving the slab side its chamfer.
    this._box(0, 0.056, -0.10, 0.056, 0.028, 0.50, hullD);
    // Lower rail.
    this._box(0, -0.056, -0.06, 0.058, 0.026, 0.40, hullD);

    // --- Barrel shroud and muzzle brake ---
    this._box(0, 0.012, -0.44, 0.05, 0.05, 0.20, hullD);
    this._box(0, 0.012, -0.565, 0.036, 0.036, 0.09, dark);
    // Brake vents.
    for (let i = 0; i < 3; i++) {
      this._box(0, 0.038, -0.545 - i * 0.028, 0.014, 0.012, 0.012, DARK ? dark : dark);
    }

    // --- Holo sight on top ---
    this._box(0, 0.098, -0.16, 0.052, 0.055, 0.075, hullD);
    this._box(0, 0.126, -0.16, 0.062, 0.012, 0.085, dark);
    // The lens, glowing teal — the eye is drawn straight to this.
    const lens = this._box(0, 0.098, -0.199, 0.030, 0.030, 0.004, glow);
    this.sightLens = lens;

    // --- Charge cell on the side (the round port on the reference) ---
    const cell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.021, 0.012, 14), glow
    );
    cell.rotation.z = Math.PI / 2;
    cell.position.set(0.040, 0.004, -0.13);
    this.group.add(cell);
    this.chargeCell = cell;

    // --- Magazine ---
    this._box(0, -0.115, 0.02, 0.048, 0.12, 0.085, dark, 0.06);
    this._box(0, -0.176, 0.024, 0.052, 0.014, 0.09, hullD, 0.06);

    // --- Pistol grip ---
    this._box(0, -0.115, 0.135, 0.044, 0.13, 0.058, dark, -0.20);

    // --- Stock ---
    this._box(0, -0.012, 0.20, 0.05, 0.075, 0.13, hull);
    this._box(0, -0.012, 0.275, 0.056, 0.095, 0.03, hullD);

    // --- Side panel detail, so the flat slab is not featureless ---
    this._box(0.039, 0.012, -0.26, 0.004, 0.045, 0.12, hullD);
    this._box(-0.039, 0.012, -0.26, 0.004, 0.045, 0.12, hullD);

    // --- Muzzle flash ---
    // A flat white quad looks like a sheet of paper stuck to the
    // barrel. A drawn texture with a hot core, a warm falloff and a
    // few spikes reads as an explosion of burning gas instead.
    const flashMat = new THREE.MeshBasicMaterial({
      map: makeFlashTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), flashMat);
    this.flash.position.set(0, 0.012, -0.63);
    this.flash.renderOrder = 10;
    this.flash.visible = false;
    this.group.add(this.flash);

    // A small light inside the weapon scene, so the gun itself is lit
    // by its own flash.
    this.flashLight = new THREE.PointLight(0xffc072, 0, 1.2, 2);
    this.flashLight.position.set(0, 0.012, -0.55);
    this.group.add(this.flashLight);
  }

  // Called by the Weapon when a round goes off.
  onShot() {
    this.kick = 1;
    this.flashTimer = 0.045;
    // Randomise the flash so consecutive shots do not look identical.
    this.flash.rotation.z = Math.random() * Math.PI * 2;
    this.flash.scale.setScalar(0.75 + Math.random() * 0.55);
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt, { lookDeltaX = 0, lookDeltaY = 0, speed = 0, grounded = true,
               reloadProgress = 0, running = false } = {}) {
    // --- SWAY: the gun trails behind the view when you turn ---
    // Each frame we ease the sway towards the current turn amount, so it
    // overshoots slightly and then settles, like real weight on a strap.
    const targetSwayX = THREE.MathUtils.clamp(-lookDeltaX * 6, -1, 1);
    const targetSwayY = THREE.MathUtils.clamp(-lookDeltaY * 6, -1, 1);
    const ease = Math.min(1, 9 * dt);
    this.swayX += (targetSwayX - this.swayX) * ease;
    this.swayY += (targetSwayY - this.swayY) * ease;

    // --- BOB: rises and falls in time with footsteps ---
    let bobX = 0, bobY = 0;
    if (grounded && speed > 0.5) {
      this.bobTimer += dt * (running ? 14 : 10.5);
      const amp = WEAPON.bobAmount * (running ? 1.5 : 1) * Math.min(speed / 4.5, 1.6);
      bobX = Math.cos(this.bobTimer) * amp;
      bobY = Math.abs(Math.sin(this.bobTimer)) * -amp;
    }

    // --- KICK: decays back to rest after each shot ---
    this.kick -= this.kick * Math.min(1, 14 * dt);
    if (this.kick < 0.001) this.kick = 0;

    // --- RELOAD: dip the gun out of frame and tilt it ---
    // A half-sine means it swings down, holds, and swings back up.
    this.reloadAnim = reloadProgress;
    const dip = Math.sin(this.reloadAnim * Math.PI);

    this.group.position.set(
      this._basePos.x + this.swayX * WEAPON.swayAmount + bobX,
      this._basePos.y + this.swayY * WEAPON.swayAmount + bobY
        - this.kick * 0.012 - dip * 0.14,
      this._basePos.z + this.kick * 0.045
    );

    this.group.rotation.set(
      this.kick * 0.09 - dip * 0.55,
      -this.swayX * 0.10 + dip * 0.35,
      this.swayX * 0.06 - dip * 0.25
    );

    // --- Muzzle flash lifetime ---
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const on = this.flashTimer > 0;
      this.flash.visible = on;
      this.flashLight.intensity = on ? 3.2 : 0;
      this.worldFlashLight.intensity = on ? 26 : 0;
    } else if (this.flash.visible) {
      this.flash.visible = false;
      this.flashLight.intensity = 0;
      this.worldFlashLight.intensity = 0;
    }
  }
}

// ---------------------------------------------------------------------
//  Draw the muzzle flash texture.
//
//  Done with a 2D canvas at startup rather than loading an image file,
//  so the game stays a single self-contained download.
// ---------------------------------------------------------------------
function makeFlashTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const mid = size / 2;

  // Spikes first, so the core burns over the top of them.
  g.save();
  g.translate(mid, mid);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + Math.random() * 0.4;
    const len = mid * (0.45 + Math.random() * 0.5);
    const wide = 0.09 + Math.random() * 0.10;
    const grad = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
    grad.addColorStop(0, 'rgba(255,225,170,0.95)');
    grad.addColorStop(1, 'rgba(255,150,50,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a - wide) * len, Math.sin(a - wide) * len);
    g.lineTo(Math.cos(a + wide) * len, Math.sin(a + wide) * len);
    g.closePath();
    g.fill();
  }
  g.restore();

  // Hot core: white in the middle, fading through amber to nothing.
  const core = g.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.55);
  core.addColorStop(0.00, 'rgba(255,255,245,1)');
  core.addColorStop(0.25, 'rgba(255,226,160,0.92)');
  core.addColorStop(0.60, 'rgba(255,150,52,0.35)');
  core.addColorStop(1.00, 'rgba(255,110,30,0)');
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = core;
  g.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
