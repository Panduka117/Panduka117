import * as THREE from 'three';
import { PLAYER } from '../config.js';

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
  }

  // The speed an upward jump needs to start at, to reach jumpHeight.
  // (Standard physics: v = sqrt(2 * gravity * height))
  get _jumpVelocity() {
    return Math.sqrt(2 * PLAYER.gravity * PLAYER.jumpHeight);
  }

  update(dt) {
    this._updateLook();
    this._updateMovement(dt);
    this._updateCamera(dt);
  }

  // ------------------------------------------------------------------
  //  Mouse look
  // ------------------------------------------------------------------
  _updateLook() {
    const sens = PLAYER.mouseSensitivity;

    // Moving the mouse right should turn us right, which is a NEGATIVE
    // rotation around the up axis in Three.js's coordinate system.
    this.yaw   -= this.input.mouseDX * sens;
    this.pitch -= this.input.mouseDY * sens;

    // Stop the player from somersaulting their own neck.
    this.pitch = Math.max(-PLAYER.maxPitch, Math.min(PLAYER.maxPitch, this.pitch));
  }

  // ------------------------------------------------------------------
  //  Walking, running, jumping
  // ------------------------------------------------------------------
  _updateMovement(dt) {
    const a = this.input.actions;

    // --- Work out which way "forward" is, based on where we're looking.
    // We deliberately ignore pitch here: looking at the sky should not
    // make you walk into the air.
    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set( Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    // --- Combine the held keys into a single desired direction.
    this._wish.set(0, 0, 0);
    if (a.forward) this._wish.add(this._forward);
    if (a.back)    this._wish.sub(this._forward);
    if (a.right)   this._wish.add(this._right);
    if (a.left)    this._wish.sub(this._right);

    // Normalising stops diagonal movement being ~1.4x faster.
    if (this._wish.lengthSq() > 0) this._wish.normalize();

    // Running only counts if you are actually trying to move.
    this.isRunning = a.run && this._wish.lengthSq() > 0;
    const targetSpeed = this.isRunning ? PLAYER.runSpeed : PLAYER.walkSpeed;

    // --- Accelerate towards the desired velocity.
    const control = this.grounded ? 1.0 : PLAYER.airControl;
    const accel = PLAYER.groundAccel * control * dt;

    const desiredX = this._wish.x * targetSpeed;
    const desiredZ = this._wish.z * targetSpeed;

    this.velocity.x += (desiredX - this.velocity.x) * Math.min(accel / targetSpeed, 1);
    this.velocity.z += (desiredZ - this.velocity.z) * Math.min(accel / targetSpeed, 1);

    // --- Friction: when not pressing anything on the ground, slow down.
    if (this.grounded && this._wish.lengthSq() === 0) {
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
    if (a.jump && canJump) {
      this.velocity.y = this._jumpVelocity;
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
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }
}
