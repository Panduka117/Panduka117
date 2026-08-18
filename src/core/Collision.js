import * as THREE from 'three';

// =====================================================================
//  Collision - stops the player walking through solid objects.
// ---------------------------------------------------------------------
//  HOW IT WORKS (simple version):
//  Every solid thing in the level is stored as an invisible box.
//  The player is also treated as a box.
//  Each frame we move the player one axis at a time (first sideways,
//  then forward/back, then up/down). After each single-axis move we
//  check "am I inside a wall?" and if so we push straight back out
//  along that same axis.
//
//  Doing one axis at a time is the trick that makes sliding along a
//  wall feel smooth instead of sticking.
// =====================================================================

// How much the boxes must genuinely overlap before we call it a
// collision. Without this, boxes that are merely *touching* count as
// overlapping, and the player jitters against every surface.
const EPS = 1e-4;

export class CollisionWorld {
  constructor() {
    this.colliders = []; // array of THREE.Box3
  }

  // Register a solid box. Called by the level builder for each wall,
  // crate, building, etc.
  addBox(box3) {
    this.colliders.push(box3);
    return box3;
  }

  // Convenience: build a collider from a centre point and a size.
  addBoxFromCenter(cx, cy, cz, sizeX, sizeY, sizeZ) {
    const half = new THREE.Vector3(sizeX / 2, sizeY / 2, sizeZ / 2);
    const center = new THREE.Vector3(cx, cy, cz);
    return this.addBox(new THREE.Box3(
      center.clone().sub(half),
      center.clone().add(half)
    ));
  }

  // Build the player's box, given where their feet are.
  _playerBox(feetPos, radius, height, out) {
    out.min.set(feetPos.x - radius, feetPos.y,          feetPos.z - radius);
    out.max.set(feetPos.x + radius, feetPos.y + height, feetPos.z + radius);
    return out;
  }

  // True only when the boxes genuinely overlap, not when they merely touch.
  _overlaps(a, b) {
    return a.min.x < b.max.x - EPS && a.max.x > b.min.x + EPS &&
           a.min.y < b.max.y - EPS && a.max.y > b.min.y + EPS &&
           a.min.z < b.max.z - EPS && a.max.z > b.min.z + EPS;
  }

  // Would a box of this size collide with anything solid? Used by the
  // creature to check whether it can walk somewhere before it tries.
  isBlocked(box, ignore = null) {
    for (const c of this.colliders) {
      if (c === ignore || c.isEmpty()) continue;
      if (this._overlaps(box, c)) return true;
    }
    return false;
  }

  /**
   * Move the player and resolve collisions.
   *
   * @param position  THREE.Vector3 - the player's FEET position (modified in place)
   * @param motion    THREE.Vector3 - how far they want to move this frame
   * @param radius    player half-width
   * @param height    player height
   * @returns { grounded, hitCeiling }
   */
  moveAndCollide(position, motion, radius, height) {
    const box = new THREE.Box3();
    let grounded = false;
    let hitCeiling = false;

    // Remember where the feet were BEFORE we move vertically. The
    // up/down step needs this to tell the difference between "landing
    // on top of a crate" and "brushing past the side of a tower".
    const prevFeetY = position.y;
    const prevHeadY = position.y + height;

    // ---- 1. Sideways (X) ----
    position.x += motion.x;
    this._playerBox(position, radius, height, box);
    for (const c of this.colliders) {
      if (!this._overlaps(box, c)) continue;
      // Push out of the box along X, in whichever direction is nearer.
      const playerCenterX = (box.min.x + box.max.x) / 2;
      const colliderCenterX = (c.min.x + c.max.x) / 2;
      if (playerCenterX < colliderCenterX) position.x -= (box.max.x - c.min.x);
      else                                 position.x += (c.max.x - box.min.x);
      this._playerBox(position, radius, height, box);
    }

    // ---- 2. Forward/back (Z) ----
    position.z += motion.z;
    this._playerBox(position, radius, height, box);
    for (const c of this.colliders) {
      if (!this._overlaps(box, c)) continue;
      const playerCenterZ = (box.min.z + box.max.z) / 2;
      const colliderCenterZ = (c.min.z + c.max.z) / 2;
      if (playerCenterZ < colliderCenterZ) position.z -= (box.max.z - c.min.z);
      else                                 position.z += (c.max.z - box.min.z);
      this._playerBox(position, radius, height, box);
    }

    // ---- 3. Up/down (Y) ----
    //
    // IMPORTANT: we only snap the player onto the top of a box if their
    // feet were already at or above that top surface a moment ago.
    //
    // Without that check, standing against a 7-metre wall while falling
    // would teleport the player onto the roof of it, because the code
    // would see "falling + overlapping" and helpfully stand them up on
    // the nearest surface. The same logic applies upside-down for
    // ceilings.
    position.y += motion.y;
    this._playerBox(position, radius, height, box);
    for (const c of this.colliders) {
      if (!this._overlaps(box, c)) continue;

      if (motion.y <= 0 && prevFeetY >= c.max.y - EPS) {
        // Falling onto the top face: land on it.
        position.y = c.max.y;
        grounded = true;
      } else if (motion.y > 0 && prevHeadY <= c.min.y + EPS) {
        // Rising into the underside: bonk.
        position.y = c.min.y - height;
        hitCeiling = true;
      } else {
        // We are level with the side of this box, not its top or
        // bottom. Vertical movement should not be affected at all —
        // the sideways steps above already stopped us.
        continue;
      }
      this._playerBox(position, radius, height, box);
    }

    // ---- 4. The ground plane at y = 0 ----
    if (position.y <= 0) {
      position.y = 0;
      grounded = true;
    }

    return { grounded, hitCeiling };
  }
}
