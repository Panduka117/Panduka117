import * as THREE from 'three';
import { WEAPON } from '../config.js';

// =====================================================================
//  Weapon - the FALTO-1's rules. No graphics, no sound, just logic.
// ---------------------------------------------------------------------
//  Keeping the RULES (ammo, timing, damage) apart from the LOOK
//  (ViewModel.js) and the SOUND (Audio.js) means you can retune the
//  gun without touching any 3D code, and add a second weapon later by
//  copying this one file.
//
//  STATES the weapon can be in:
//      READY     - can shoot
//      COOLDOWN  - just fired, waiting for the next round
//      RELOADING - magazine being changed, cannot shoot
//      EMPTY     - magazine and reserve both dry
// =====================================================================

export const FireMode = { SEMI: 'SEMI', BURST: 'BURST' };

export class Weapon {
  constructor(camera, collisionWorld, audio) {
    this.camera = camera;
    this.world = collisionWorld;
    this.audio = audio;

    // --- Ammunition ---
    this.magazine = WEAPON.magazineSize;
    this.reserve  = WEAPON.reserveAmmo;

    // --- State ---
    this.mode = FireMode.SEMI;
    this.reloading = false;
    this.reloadTimer = 0;
    this.cooldown = 0;
    this.spread = WEAPON.spreadHip;

    // Burst fire in progress.
    this.burstLeft = 0;
    this.burstTimer = 0;

    // Semi-auto must not repeat while the trigger is held down, so we
    // remember whether the trigger has been released since the last shot.
    this.triggerReleased = true;

    // --- Recoil applied to the camera, in radians. The Player adds
    //     these to its own aim each frame and they decay back to zero.
    this.recoilPitch = 0;
    this.recoilYaw = 0;

    // Set by whoever creates us, so a shot can tell the world it hit
    // something (impact sparks, damage on a target).
    this.onHit = null;
    this.onShoot = null;
    this.onDryFire = null;
    this.onReloadStart = null;
    this.onReloadEnd = null;

    // Things a bullet can hit, added by the level.
    this.targets = [];

    this._raycaster = new THREE.Raycaster();
    this._raycaster.far = WEAPON.maxRange;
    this._dir = new THREE.Vector3();
    this._origin = new THREE.Vector3();
  }

  // Seconds between rounds, derived from rounds-per-minute.
  get shotInterval() { return 60 / WEAPON.fireRate; }

  get isEmpty() { return this.magazine === 0 && this.reserve === 0; }
  get canReload() {
    return !this.reloading
        && this.reserve > 0
        && this.magazine < WEAPON.magazineSize;
  }
  // How many more times the magazine can be filled from what is carried.
  get reloadsLeft() { return Math.floor(this.reserve / WEAPON.magazineSize); }

  toggleFireMode() {
    this.mode = this.mode === FireMode.SEMI ? FireMode.BURST : FireMode.SEMI;
    return this.mode;
  }

  // ------------------------------------------------------------------
  //  Trigger
  // ------------------------------------------------------------------
  pullTrigger() {
    if (this.reloading) return;

    // Semi-auto and burst both fire once per trigger PULL, so ignore a
    // trigger that is simply still being held from the last shot.
    if (!this.triggerReleased) return;
    this.triggerReleased = false;

    if (this.magazine === 0) {
      if (this.onDryFire) this.onDryFire();
      // Reload automatically when the player tries to shoot on empty.
      // Beginners find a gun that silently does nothing very confusing.
      if (this.canReload) this.startReload();
      return;
    }

    if (this.mode === FireMode.BURST) {
      this.burstLeft = Math.min(WEAPON.burstCount, this.magazine);
      this.burstTimer = 0;
    } else {
      if (this.cooldown <= 0) this._fireOneRound();
    }
  }

  releaseTrigger() { this.triggerReleased = true; }

  // ------------------------------------------------------------------
  //  Reload
  // ------------------------------------------------------------------
  startReload() {
    if (!this.canReload) return false;
    this.reloading = true;
    this.reloadTimer = WEAPON.reloadTime;
    this.burstLeft = 0;
    if (this.onReloadStart) this.onReloadStart();
    return true;
  }

  _finishReload() {
    // Take from the reserve only what is needed to top the magazine up.
    // Rounds already in the magazine are NOT thrown away.
    const needed = WEAPON.magazineSize - this.magazine;
    const taken = Math.min(needed, this.reserve);
    this.magazine += taken;
    this.reserve -= taken;
    this.reloading = false;
    if (this.onReloadEnd) this.onReloadEnd();
  }

  // ------------------------------------------------------------------
  //  Firing one round
  // ------------------------------------------------------------------
  _fireOneRound() {
    this.magazine--;
    this.cooldown = this.shotInterval;

    // --- Where does the shot go? ---
    // Straight down the middle of the screen, nudged by the current
    // spread cone so sustained fire is not pixel-perfect.
    this.camera.getWorldDirection(this._dir);
    this._applySpread(this._dir);
    this.camera.getWorldPosition(this._origin);

    const hit = this._trace(this._origin, this._dir);

    // --- Consequences ---
    if (this.onShoot) this.onShoot(hit);
    if (hit && this.onHit) this.onHit(hit);

    // --- Recoil and accuracy loss ---
    this.recoilPitch += WEAPON.recoilPitch;
    this.recoilYaw += (Math.random() - 0.5) * 2 * WEAPON.recoilYaw;
    this.spread = Math.min(WEAPON.spreadMax, this.spread + WEAPON.spreadPerShot);
  }

  // Nudge a direction randomly inside a cone.
  _applySpread(dir) {
    const rad = THREE.MathUtils.degToRad(this.spread);
    // A random point in a disc, so the shots cluster towards the centre
    // rather than forming a ring at the edge of the cone.
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * rad;

    // Build two axes at right angles to the aim direction to offset along.
    const up = Math.abs(dir.y) > 0.99
      ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(dir, up).normalize();
    const realUp = new THREE.Vector3().crossVectors(right, dir).normalize();

    dir.addScaledVector(right, Math.cos(angle) * radius);
    dir.addScaledVector(realUp, Math.sin(angle) * radius);
    dir.normalize();
  }

  // ------------------------------------------------------------------
  //  Hitscan: find the first thing along the line of fire.
  // ------------------------------------------------------------------
  //  Two things can be hit, and they are checked separately:
  //    * TARGETS  - meshes with hit boxes (practice panels, and later
  //                 the creature). These take damage.
  //    * THE WORLD - the level's collision boxes. These just stop the
  //                 bullet and make a spark.
  //  Whichever is nearer wins.
  // ------------------------------------------------------------------
  _trace(origin, dir) {
    let best = null;

    // --- Targets ---
    for (const target of this.targets) {
      if (!target.alive) continue;
      const point = this._rayBox(origin, dir, target.box);
      if (point && (!best || point.distance < best.distance)) {
        best = { ...point, target, type: 'target' };
      }
    }

    // --- Level geometry ---
    for (const box of this.world.colliders) {
      const point = this._rayBox(origin, dir, box);
      if (point && (!best || point.distance < best.distance)) {
        best = { ...point, target: null, type: 'world' };
      }
    }

    // --- The ground plane at y = 0 ---
    if (dir.y < -0.0001) {
      const distance = -origin.y / dir.y;
      if (distance > 0 && distance <= WEAPON.maxRange
          && (!best || distance < best.distance)) {
        best = {
          distance,
          point: origin.clone().addScaledVector(dir, distance),
          normal: new THREE.Vector3(0, 1, 0),
          target: null, type: 'world',
        };
      }
    }

    return best;
  }

  // Where does a ray enter an axis-aligned box?
  //
  // The "slab method": for each axis work out the range of distances
  // along the ray where it is inside the box's span on that axis. If
  // all three ranges overlap, the ray passes through the box, and the
  // start of the overlap is the entry point.
  _rayBox(origin, dir, box) {
    let tmin = 0, tmax = WEAPON.maxRange;
    let hitAxis = 0, hitSign = 1;

    const o = [origin.x, origin.y, origin.z];
    const d = [dir.x, dir.y, dir.z];
    const lo = [box.min.x, box.min.y, box.min.z];
    const hi = [box.max.x, box.max.y, box.max.z];

    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-8) {
        // Ray runs parallel to this pair of faces: it either starts
        // inside the slab or it can never hit the box at all.
        if (o[a] < lo[a] || o[a] > hi[a]) return null;
        continue;
      }
      const inv = 1 / d[a];
      let t1 = (lo[a] - o[a]) * inv;
      let t2 = (hi[a] - o[a]) * inv;
      let sign = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
      if (t1 > tmin) { tmin = t1; hitAxis = a; hitSign = sign; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (tmin <= 0.0001) return null; // the muzzle is already inside it

    const normal = new THREE.Vector3();
    normal.setComponent(hitAxis, hitSign);

    return {
      distance: tmin,
      point: origin.clone().addScaledVector(dir, tmin),
      normal,
    };
  }

  // ------------------------------------------------------------------
  //  Per-frame update
  // ------------------------------------------------------------------
  update(dt) {
    // --- Reload countdown ---
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this._finishReload();
    }

    // --- Fire-rate cooldown ---
    if (this.cooldown > 0) this.cooldown -= dt;

    // --- Burst fire: keep letting rounds go until the burst is done ---
    if (this.burstLeft > 0 && !this.reloading) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        if (this.magazine > 0) {
          this._fireOneRound();
          this.burstLeft--;
          this.burstTimer = WEAPON.burstDelay;
        } else {
          this.burstLeft = 0;
        }
      }
    }

    // --- Accuracy recovers while you are not shooting ---
    this.spread = Math.max(
      WEAPON.spreadHip, this.spread - WEAPON.spreadRecover * dt
    );

    // --- Recoil settles back towards centre ---
    const settle = Math.min(1, WEAPON.recoilRecover * dt);
    this.recoilPitch -= this.recoilPitch * settle;
    this.recoilYaw   -= this.recoilYaw * settle;
  }
}
