import * as THREE from 'three';
import { MAT } from './Materials.js';

// =====================================================================
//  Targets - a small firing range in the colony plaza.
// ---------------------------------------------------------------------
//  There is no creature yet, so without these there would be nothing to
//  shoot at and no way to check that damage actually works. Each panel
//  has health, flinches when hit, and falls over when destroyed.
//
//  This is also a dry run for the creature: it uses the same "box with
//  health that the weapon can hit" idea, so when the creature arrives
//  it can reuse this exactly.
// =====================================================================

export class Target {
  constructor(scene, x, z, health = 100) {
    this.scene = scene;
    this.maxHealth = health;
    this.health = health;
    this.alive = true;
    this.flinch = 0;
    this.fallAngle = 0;

    const w = 1.0, h = 1.7;
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    scene.add(this.group);

    // Post.
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.75, 0.1), MAT.hullDark);
    post.position.y = 0.375;
    post.castShadow = true;
    this.group.add(post);

    // The plate itself.
    this.plate = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.62, 0.09), MAT.hullMid);
    this.plate.position.y = 0.75 + h * 0.31;
    this.plate.castShadow = true;
    this.group.add(this.plate);

    // Concentric rings so it reads as a target at a glance.
    //
    // These sit on the +Z face, which is the side the player walks up
    // to. A flat ring faces +Z by default, so no rotation is needed —
    // putting them on -Z would hide the markings round the back where
    // nobody ever sees them.
    for (const r of [0.34, 0.20]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r * 0.74, r, 22), MAT.hazardOrange
      );
      ring.position.set(0, this.plate.position.y, 0.05);
      this.group.add(ring);
    }

    // Centre spot, glowing so it is visible in the dusk light.
    this.bull = new THREE.Mesh(
      new THREE.CircleGeometry(0.09, 16),
      new THREE.MeshStandardMaterial({
        color: 0x000000, emissive: 0x4fd6d0, emissiveIntensity: 1.8, roughness: 1,
      })
    );
    this.bull.position.set(0, this.plate.position.y, 0.051);
    this.group.add(this.bull);

    // The box the weapon actually tests bullets against. It is kept in
    // world coordinates and refreshed whenever the target moves.
    this.box = new THREE.Box3();
    this._refreshBox();
  }

  _refreshBox() {
    const p = this.group.position;
    const cy = this.plate.position.y;
    const hw = 0.5, hh = 0.53, hd = 0.06;
    this.box.min.set(p.x - hw, cy - hh, p.z - hd);
    this.box.max.set(p.x + hw, cy + hh, p.z + hd);
  }

  // Returns true if this hit destroyed the target.
  takeDamage(amount) {
    if (!this.alive) return false;
    this.health -= amount;
    this.flinch = 1;

    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      // Empty the hit box so bullets pass straight through from now on.
      this.box.makeEmpty();
      return true;
    }

    // Redden the plate as it takes damage, so you can read its
    // condition without a health bar.
    const t = this.health / this.maxHealth;
    this.plate.material = this.plate.material.clone();
    this.plate.material.color.setRGB(0.42 + (1 - t) * 0.5, 0.46 * t, 0.48 * t);
    return false;
  }

  update(dt) {
    // Flinch: a quick backwards nudge when struck.
    if (this.flinch > 0) {
      this.flinch -= dt * 6;
      if (this.flinch < 0) this.flinch = 0;
      this.group.rotation.x = -this.flinch * 0.11;
    }

    // Death: topple backwards and stay down.
    if (!this.alive && this.fallAngle < Math.PI / 2) {
      this.fallAngle = Math.min(Math.PI / 2, this.fallAngle + dt * 3.4);
      this.group.rotation.x = -this.fallAngle;
      this.bull.visible = false;
    }
  }
}

// Build the little range at the north end of the plaza.
export function createFiringRange(scene) {
  const targets = [];
  for (const [x, z] of [[-5, -33], [0, -34], [5, -33]]) {
    targets.push(new Target(scene, x, z));
  }
  return targets;
}
