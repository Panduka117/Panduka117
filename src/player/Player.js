import * as THREE from 'three';
import { PLAYER, HEALTH } from '../config.js';

// =====================================================================
//  Player - the first-person controller.
// ---------------------------------------------------------------------
//  Responsibilities:
//    * turn mouse movement into looking around
//    * turn WASD into walking / running
//    * handle jumping and gravity
//    * keep the camera at eye height with a subtle head-bob
//
//  The player's "position" is their FEET, on the floor. The camera is
//  placed above that at eyeHeight.
// =====================================================================

export class Player {
  constructor(camera, input, collisionWorld) {
    this.camera = camera;
    this.input = input;
    this.world = collisionWorld;

    // Where the feet are.
    this.position = new THREE.Vector3(
      PLAYER.spawn.x, PLAYER.spawn.y, PLAYER.spawn.z
    );

    // How fast we are moving, in metres per second.
    this.velocity = new THREE.Vector3();

    // Where we are looking.
    //   yaw   = turning left/right
    //   pitch = looking up/down
    this.yaw = PLAYER.spawnYaw;
    this.pitch = 0;

    // --- Health ---
    this.maxHealth = HEALTH.max;
    this.health = HEALTH.max;
    this.timeSinceHit = 999;   // long enough that regen is available at spawn
    this.invulnTimer = 0;
    this.onDamaged = null;     // set by Game, for the sound and screen flash
    this.onDied = null;

    this.grounded = false;
    this.timeSinceGrounded = 0; // used for "coyote time"
    this.bobTimer = 0;
    this.isRunning = false;

    // Reusable maths objects. Creating these every frame would make
    // the browser's garbage collector stutter, so we make them once.
    this._forward = new THREE.Vector3();
    this._right   = new THREE.Vector3();
    this._wish    = new THREE.Vector3();
    this._motion  = new THREE.Vector3();
    this._move    = { x: 0, y: 0 }; // analog input from keyboard or thumbstick
    this._look    = { x: 0, y: 0 }; // look delta in radians

    // Recoil pushed in by the weapon.
    //
    // This is an OFFSET added to the camera at the moment it is
    // positioned — it is deliberately NOT added to yaw/pitch. If it
    // were, every frame would add the kick again on top of the last
    // one and the view would spin off into the sky. As an offset it
    // simply decays back to zero and the player's aim is untouched.
    this.recoilPitch = 0;
    this.recoilYaw = 0;
  }

  // The speed an upward jump needs to start at, to reach jumpHeight.
  // (Standard physics: v = sqrt(2 * gravity * height))
  get _jumpVelocity() {
    return Math.sqrt(2 * PLAYER.gravity * PLAYER.jumpHeight);
  }

  // ------------------------------------------------------------------
  //  Damage
  // ------------------------------------------------------------------
  //  The invulnerability window matters: without it, standing inside
  //  the creature would apply damage on consecutive frames and kill
  //  the player instantly with no chance to react.
  // ------------------------------------------------------------------
  takeDamage(amount) {
    if (this.invulnTimer > 0 || this.health <= 0) return false;

    this.health = Math.max(0, this.health - amount);
    this.invulnTimer = HEALTH.invulnerable;
    this.timeSinceHit = 0;

    if (this.onDamaged) this.onDamaged(amount);
    if (this.health <= 0 && this.onDied) this.onDied();
    return true;
  }

  get isDead() { return this.health <= 0; }

  _updateHealth(dt) {
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    this.timeSinceHit += dt;

    // Heal back up, but only after a quiet spell out of combat.
    if (this.health > 0 && this.health < this.maxHealth
        && this.timeSinceHit >= HEALTH.regenDelay) {
      this.health = Math.min(this.maxHealth, this.health + HEALTH.regenRate * dt);
    }
  }

  reviveAtSpawn() {
    this.health = this.maxHealth;
    this.invulnTimer = 0;
    this.timeSinceHit = 999;
  }

  update(dt) {
    this._updateHealth(dt);
    this._updateLook();
    this._updateMovement(dt);
    this._updateCamera(dt);
  }

  // ------------------------------------------------------------------
  //  Mouse look
  // ------------------------------------------------------------------
  _updateLook() {
    // Already in radians, and already combines mouse + touch.
    const look = this.input.getLookDelta(this._look);

    // Moving right should turn us right, which is a NEGATIVE rotation
    // around the up axis in Three.js's coordinate system.
    this.yaw   -= look.x;
    this.pitch -= look.y;

    // Stop the player from somersaulting their own neck.
    this.pitch = Math.max(-PLAYER.maxPitch, Math.min(PLAYER.maxPitch, this.pitch));
  }

  // ------------------------------------------------------------------
  //  Walking, running, jumping
  // ------------------------------------------------------------------
  _updateMovement(dt) {
    // --- Work out which way "forward" is, based on where we're looking.
    // We deliberately ignore pitch here: looking at the sky should not
    // make you walk into the air.
    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set( Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    // --- Ask Input which way we want to go.
    // This is a pair of numbers between -1 and 1, so it works
    // identically for WASD and for an analog thumbstick.
    const move = this.input.getMoveVector(this._move);

    this._wish.set(0, 0, 0);
    this._wish.addScaledVector(this._forward, move.y);
    this._wish.addScaledVector(this._right,   move.x);

    // How hard is the stick being pushed? 0 = still, 1 = full tilt.
    // On a keyboard this is always 0 or 1.
    const throttle = Math.min(Math.hypot(move.x, move.y), 1);

    // Running only counts if you are actually trying to move.
    this.isRunning = this.input.isRunning() && throttle > 0;
    const maxSpeed = this.isRunning ? PLAYER.runSpeed : PLAYER.walkSpeed;

    // A half-pushed thumbstick should walk at half speed.
    const targetSpeed = maxSpeed * throttle;

    // --- Accelerate towards the desired velocity.
    const control = this.grounded ? 1.0 : PLAYER.airControl;
    const accel = PLAYER.groundAccel * control * dt;

    // The direction we want to travel, scaled to the target speed.
    const dirLen = this._wish.length();
    if (dirLen > 0) this._wish.multiplyScalar(1 / dirLen);

    const desiredX = this._wish.x * targetSpeed;
    const desiredZ = this._wish.z * targetSpeed;

    // Blend towards the desired velocity. We divide by maxSpeed (not
    // targetSpeed) so that a gently-pushed stick does not accelerate
    // sluggishly — the response time stays the same at any throttle.
    const blend = Math.min(accel / maxSpeed, 1);
    this.velocity.x += (desiredX - this.velocity.x) * blend;
    this.velocity.z += (desiredZ - this.velocity.z) * blend;

    // --- Friction: when not pressing anything on the ground, slow down.
    if (this.grounded && throttle === 0) {
      const drop = PLAYER.groundFriction * dt;
      const factor = Math.max(0, 1 - drop);
      this.velocity.x *= factor;
      this.velocity.z *= factor;
    }

    // --- Gravity ---
    this.velocity.y -= PLAYER.gravity * dt;

    // --- Jump ---
    // "Coyote time" lets you still jump for a split second after walking
    // off an edge. It feels fairer and is used by most modern games.
    const canJump = this.grounded || this.timeSinceGrounded < PLAYER.coyoteTime;
    if (this.input.wantsJump() && canJump) {
      this.velocity.y = this._jumpVelocity;
      // --- Health ---
    this.maxHealth = HEALTH.max;
    this.health = HEALTH.max;
    this.timeSinceHit = 999;   // long enough that regen is available at spawn
    this.invulnTimer = 0;
    this.onDamaged = null;     // set by Game, for the sound and screen flash
    this.onDied = null;

    this.grounded = false;
      this.timeSinceGrounded = PLAYER.coyoteTime; // stops double-jumping
    }

    // --- Move, and slide along anything we bump into ---
    this._motion.copy(this.velocity).multiplyScalar(dt);
    const result = this.world.moveAndCollide(
      this.position, this._motion, PLAYER.radius, PLAYER.height
    );

    if (result.grounded) {
      this.grounded = true;
      this.timeSinceGrounded = 0;
      if (this.velocity.y < 0) this.velocity.y = 0;
    } else {
      // --- Health ---
    this.maxHealth = HEALTH.max;
    this.health = HEALTH.max;
    this.timeSinceHit = 999;   // long enough that regen is available at spawn
    this.invulnTimer = 0;
    this.onDamaged = null;     // set by Game, for the sound and screen flash
    this.onDied = null;

    this.grounded = false;
      this.timeSinceGrounded += dt;
    }

    // Bonked our head: stop rising immediately.
    if (result.hitCeiling && this.velocity.y > 0) this.velocity.y = 0;
  }

  // ------------------------------------------------------------------
  //  Camera placement
  // ------------------------------------------------------------------
  _updateCamera(dt) {
    // Head-bob: a gentle up/down sway while walking, which sells the
    // feeling of footsteps without needing any animation.
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    let bob = 0;
    if (this.grounded && horizontalSpeed > 0.5) {
      this.bobTimer += dt * PLAYER.headbobSpeed * (this.isRunning ? 1.35 : 1.0);
      bob = Math.sin(this.bobTimer) * PLAYER.headbobAmount
            * (this.isRunning ? 1.5 : 1.0);
    } else {
      // Ease the bob back to neutral so it doesn't snap when you stop.
      this.bobTimer = 0;
    }

    this.camera.position.set(
      this.position.x,
      this.position.y + PLAYER.eyeHeight + bob,
      this.position.z
    );

    // Apply rotation. 'YXZ' order means yaw is applied before pitch,
    // which is exactly what a first-person camera needs — any other
    // order makes the view roll sideways when you look around.
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + this.recoilYaw;
    this.camera.rotation.x = THREE.MathUtils.clamp(
      this.pitch + this.recoilPitch, -PLAYER.maxPitch, PLAYER.maxPitch
    );
  }
}
