import * as THREE from 'three';
import { CREATURE } from '../config.js';
import { Gargantuan } from './Gargantuan.js';

// =====================================================================
//  Creature - Gargantuan's behaviour, health and hit zones.
// ---------------------------------------------------------------------
//  THE STATE MACHINE
//
//      IDLE  --(bored)-->  WANDER
//        ^                    |
//        |               (sees player)
//        |                    v
//      (loses player) <--  ALERT  --(roars)--> CHASE
//                                                |
//                                          (in reach)
//                                                v
//                                             ATTACK
//                                        windup -> strike -> recover
//
//      any state --(health hits 0)--> DEAD
//
//  ATTACK is deliberately split into three parts. The windup is a
//  visible telegraph, and damage only lands on the single strike frame
//  and only if the player is STILL in reach. That means a swing can be
//  backed away from, which is what makes the fight feel fair rather
//  than like taking unavoidable chip damage.
// =====================================================================

export const State = {
  IDLE:   'IDLE',
  WANDER: 'WANDER',
  ALERT:  'ALERT',
  CHASE:  'CHASE',
  ATTACK: 'ATTACK',
  DEAD:   'DEAD',
};

export class Creature {
  constructor(scene, collisionWorld, player) {
    this.scene = scene;
    this.collision = collisionWorld;
    this.player = player;

    this.model = new Gargantuan(scene);
    this.scale = CREATURE.height;
    this.model.root.scale.setScalar(this.scale);

    // --- Position and facing ---
    this.position = new THREE.Vector3(CREATURE.spawn.x, 0, CREATURE.spawn.z);
    this.home = this.position.clone();
    this.yaw = Math.PI;
    this.speed = 0;

    // --- Health ---
    this.maxHealth = CREATURE.health;
    this.health = CREATURE.health;
    this.alive = true;

    // --- State ---
    this.state = State.IDLE;
    this.stateTime = 0;
    this.aware = false;          // has it ever noticed the player?
    this.wanderTarget = null;
    this.pauseTimer = 1.0;
    this.attackCooldown = 0;
    this.attackPhase = 0;        // 0..1 through the current swing
    this.hasStruckThisSwing = false;
    this.flinch = 0;
    this.deathTimer = 0;

    // --- Callbacks, set by Game ---
    this.onRoar = null;
    this.onFootstep = null;
    this.onHurt = null;          // (damage, zoneName, worldPoint)
    this.onDeath = null;
    this.onAttackLands = null;   // (damage)

    this._lastFootPhase = 0;
    this._tmp = new THREE.Vector3();

    this._buildHitZones();
    this._registerBodyCollider();
  }

  // ------------------------------------------------------------------
  //  HIT ZONES
  // ------------------------------------------------------------------
  //  Each zone is a small object that satisfies exactly the same
  //  contract the weapon already uses for practice targets:
  //      .alive   .box   .takeDamage(n)
  //  so multi-zone damage needed no changes to the weapon at all.
  //
  //  The boxes are in WORLD space and are rewritten every frame from
  //  the creature's position, which is far cheaper than transforming
  //  the real geometry and is accurate enough for a hit test.
  // ------------------------------------------------------------------
  _buildHitZones() {
    const A = CREATURE.armour;

    // Each entry: name, armour multiplier, and the box's centre and
    // size as fractions of the creature's height.
    //   offset is [sideways, up, forward]  -- forward is the way it faces
    this._zoneDefs = [
      { name: 'head',  mult: A.head,  offset: [0, 0.83, -0.30], size: [0.22, 0.20, 0.30] },
      { name: 'gap',   mult: A.gap,   offset: [0, 0.76,  0.02], size: [0.16, 0.12, 0.36] },
      { name: 'plate', mult: A.plate, offset: [0, 0.56, -0.10], size: [0.38, 0.34, 0.44] },
      { name: 'limb',  mult: A.limb,  offset: [0, 0.22,  0.02], size: [0.44, 0.44, 0.34] },
      { name: 'limb',  mult: A.limb,  offset: [0, 0.45,  0.55], size: [0.24, 0.24, 0.75] },
    ];

    this.hitZones = this._zoneDefs.map((def) => {
      const zone = {
        kind: 'creature',
        name: def.name,
        multiplier: def.mult,
        creature: this,
        box: new THREE.Box3(),
        get alive() { return this.creature.alive; },
        takeDamage(raw) {
          return this.creature.takeDamage(raw * this.multiplier, this.name);
        },
      };
      return zone;
    });

    this._refreshZones();
  }

  _refreshZones() {
    if (!this.alive) {
      for (const z of this.hitZones) z.box.makeEmpty();
      return;
    }
    const s = this.scale;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);

    for (let i = 0; i < this.hitZones.length; i++) {
      const def = this._zoneDefs[i];
      const [ox, oy, oz] = def.offset;
      const [sx, sy, sz] = def.size;

      // Rotate the sideways/forward offset by the creature's facing.
      // "Forward" for this model is -Z when yaw is 0.
      const wx = this.position.x + (ox * cos - oz * -sin) * s;
      const wz = this.position.z + (ox * -sin - oz * cos) * s;
      const wy = oy * s;

      // The box stays axis-aligned. Using the larger of the two
      // horizontal sizes keeps it a fair approximation at any facing,
      // rather than shrinking when the creature turns 45 degrees.
      const half = Math.max(sx, sz) * 0.5 * s;
      this.hitZones[i].box.min.set(wx - half, wy - sy * 0.5 * s, wz - half);
      this.hitZones[i].box.max.set(wx + half, wy + sy * 0.5 * s, wz + half);
    }
  }

  // A solid body the player cannot walk through. It is a normal entry
  // in the collision world, rewritten each frame, so the existing
  // player collision handles it with no special case.
  _registerBodyCollider() {
    this.bodyCollider = new THREE.Box3();
    this.collision.addBox(this.bodyCollider);
    this._refreshBodyCollider();
  }

  _refreshBodyCollider() {
    if (!this.alive) { this.bodyCollider.makeEmpty(); return; }
    const r = 0.30 * this.scale;
    this.bodyCollider.min.set(this.position.x - r, 0, this.position.z - r);
    this.bodyCollider.max.set(this.position.x + r, 0.9 * this.scale, this.position.z + r);
  }

  // ------------------------------------------------------------------
  //  DAMAGE
  // ------------------------------------------------------------------
  takeDamage(amount, zoneName = 'limb') {
    if (!this.alive) return false;

    this.health = Math.max(0, this.health - amount);
    this.flinch = 1;
    this.model.hitFlash();

    // Being shot is how it notices you, even from behind.
    if (!this.aware) {
      this.aware = true;
      this._enter(State.ALERT);
    }

    if (this.onHurt) this.onHurt(amount, zoneName);

    if (this.health <= 0) {
      this._die();
      return true;
    }
    return false;
  }

  _die() {
    this.alive = false;
    this.speed = 0;
    this.deathTimer = 0;
    this._enter(State.DEAD);
    this._refreshZones();          // empties the hit boxes
    this._refreshBodyCollider();   // stops blocking the player
    if (this.onDeath) this.onDeath();
  }

  // ------------------------------------------------------------------
  //  SENSES
  // ------------------------------------------------------------------
  get distanceToPlayer() {
    return Math.hypot(
      this.player.position.x - this.position.x,
      this.player.position.z - this.position.z
    );
  }

  _canSeePlayer() {
    const d = this.distanceToPlayer;
    if (d > CREATURE.detectRange) return false;

    // Is the player within the creature's arc of awareness?
    const toPlayerYaw = Math.atan2(
      this.player.position.x - this.position.x,
      this.player.position.z - this.position.z
    );
    // Facing is -Z at yaw 0, so compare against yaw + PI.
    let diff = toPlayerYaw - (this.yaw + Math.PI);
    while (diff >  Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    return Math.abs(diff) <= THREE.MathUtils.degToRad(CREATURE.detectFov) / 2;
  }

  // ------------------------------------------------------------------
  //  MOVEMENT
  // ------------------------------------------------------------------
  _turnTowards(x, z, dt) {
    const want = Math.atan2(x - this.position.x, z - this.position.z) + Math.PI;
    let diff = want - this.yaw;
    while (diff >  Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const step = CREATURE.turnSpeed * dt;
    this.yaw += THREE.MathUtils.clamp(diff, -step, step);
    return Math.abs(diff);
  }

  // Would the creature's body fit here, or is a building in the way?
  _blockedAt(x, z) {
    const r = 0.30 * this.scale;
    const probe = new THREE.Box3(
      new THREE.Vector3(x - r, 0.2, z - r),
      new THREE.Vector3(x + r, 0.9 * this.scale, z + r)
    );
    for (const c of this.collision.colliders) {
      if (c === this.bodyCollider || c.isEmpty()) continue;
      if (probe.intersectsBox(c)) return true;
    }
    return false;
  }

  _moveForward(speed, dt) {
    const dx = -Math.sin(this.yaw) * speed * dt;
    const dz = -Math.cos(this.yaw) * speed * dt;

    // Try the full move, then each axis alone, so the creature slides
    // along a wall instead of grinding to a halt against it.
    if (!this._blockedAt(this.position.x + dx, this.position.z + dz)) {
      this.position.x += dx; this.position.z += dz;
      this.speed = speed;
      return true;
    }
    if (!this._blockedAt(this.position.x + dx, this.position.z)) {
      this.position.x += dx; this.speed = speed * 0.6; return true;
    }
    if (!this._blockedAt(this.position.x, this.position.z + dz)) {
      this.position.z += dz; this.speed = speed * 0.6; return true;
    }
    this.speed = 0;
    return false;
  }

  _pickWanderTarget() {
    const a = Math.random() * Math.PI * 2;
    const r = 4 + Math.random() * CREATURE.wanderRadius;
    this.wanderTarget = new THREE.Vector3(
      this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r
    );
  }

  _enter(state) {
    this.state = state;
    this.stateTime = 0;
    if (state === State.ALERT && this.onRoar) this.onRoar();
    if (state === State.ATTACK) {
      this.attackPhase = 0;
      this.hasStruckThisSwing = false;
    }
  }

  // ------------------------------------------------------------------
  //  MAIN UPDATE
  // ------------------------------------------------------------------
  update(dt) {
    this.stateTime += dt;
    if (this.flinch > 0) this.flinch = Math.max(0, this.flinch - dt / CREATURE.flinchTime);
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    if (this.state === State.DEAD) {
      this.deathTimer = Math.min(CREATURE.deathTime, this.deathTimer + dt);
      this.speed = 0;
      this._syncModel(dt);
      return;
    }

    const dist = this.distanceToPlayer;
    this.speed = 0;

    switch (this.state) {
      // ---------------------------------------------------------
      case State.IDLE: {
        if (this._canSeePlayer()) { this.aware = true; this._enter(State.ALERT); break; }
        this.pauseTimer -= dt;
        if (this.pauseTimer <= 0) { this._pickWanderTarget(); this._enter(State.WANDER); }
        break;
      }

      // ---------------------------------------------------------
      case State.WANDER: {
        if (this._canSeePlayer()) { this.aware = true; this._enter(State.ALERT); break; }
        if (!this.wanderTarget) { this._pickWanderTarget(); break; }

        this._turnTowards(this.wanderTarget.x, this.wanderTarget.z, dt);
        const moved = this._moveForward(CREATURE.wanderSpeed, dt);
        const reached = Math.hypot(
          this.wanderTarget.x - this.position.x,
          this.wanderTarget.z - this.position.z
        ) < 1.5 * this.scale * 0.4;

        // Give up on a target it cannot reach, rather than shoving at
        // a wall forever.
        if (reached || !moved || this.stateTime > 12) {
          const [lo, hi] = CREATURE.wanderPause;
          this.pauseTimer = lo + Math.random() * (hi - lo);
          this.wanderTarget = null;
          this._enter(State.IDLE);
        }
        break;
      }

      // ---------------------------------------------------------
      case State.ALERT: {
        // Stand up, roar, and fix on the player before charging. This
        // beat is what gives the player time to react.
        this._turnTowards(this.player.position.x, this.player.position.z, dt);
        if (this.stateTime >= CREATURE.alertTime) this._enter(State.CHASE);
        break;
      }

      // ---------------------------------------------------------
      case State.CHASE: {
        if (dist > CREATURE.loseRange) {
          this.aware = false;
          this.wanderTarget = null;
          this._enter(State.IDLE);
          break;
        }
        const facing = this._turnTowards(
          this.player.position.x, this.player.position.z, dt
        );

        if (dist <= CREATURE.attackRange && this.attackCooldown <= 0) {
          this._enter(State.ATTACK);
          break;
        }
        // Only run once roughly facing the right way, so it cannot
        // crab sideways at full speed.
        if (facing < 0.9) this._moveForward(CREATURE.chaseSpeed, dt);
        break;
      }

      // ---------------------------------------------------------
      case State.ATTACK: {
        const windup = CREATURE.attackWindup;
        const total = windup + CREATURE.attackRecover;
        this.attackPhase = Math.min(1, this.stateTime / total);

        // Keep tracking, but slowly, so a swing can be dodged.
        this._turnTowards(this.player.position.x, this.player.position.z, dt * 0.35);

        // THE STRIKE: one frame, at the end of the windup.
        if (!this.hasStruckThisSwing && this.stateTime >= windup) {
          this.hasStruckThisSwing = true;
          // Only connects if the player is still inside reach.
          if (dist <= CREATURE.attackRange * 1.15 && this.onAttackLands) {
            this.onAttackLands(CREATURE.attackDamage);
          }
        }

        if (this.stateTime >= total) {
          this.attackCooldown = CREATURE.attackCooldown;
          this._enter(State.CHASE);
        }
        break;
      }
    }

    this._syncModel(dt);
  }

  // Push the current state into the model, and keep the boxes aligned.
  _syncModel(dt) {
    this.model.root.position.set(this.position.x, 0, this.position.z);
    this.model.root.rotation.y = this.yaw;

    // How far through a swing are we? Peaks at the strike and falls off.
    let attackAmount = 0;
    if (this.state === State.ATTACK) {
      const windup = CREATURE.attackWindup;
      const total = windup + CREATURE.attackRecover;
      attackAmount = this.stateTime < windup
        ? this.stateTime / windup                                   // draw back
        : 1 - (this.stateTime - windup) / (total - windup);         // follow through
      attackAmount = THREE.MathUtils.clamp(attackAmount, 0, 1);
    }

    const roar = this.state === State.ALERT
      ? Math.sin(Math.min(1, this.stateTime / CREATURE.alertTime) * Math.PI)
      : 0;

    this.model.update(dt, {
      speed: this.speed,
      roar,
      attack: attackAmount,
      flinch: this.flinch,
      death: this.state === State.DEAD
        ? this.deathTimer / CREATURE.deathTime : 0,
      scale: this.scale,
    });

    // Footsteps, fired when the walk cycle passes each half stride.
    if (this.speed > 0.2 && this.onFootstep) {
      const phase = Math.floor(this.model.walkPhase / Math.PI);
      if (phase !== this._lastFootPhase) {
        this._lastFootPhase = phase;
        this.onFootstep(this.distanceToPlayer, this.scale);
      }
    }

    this._refreshZones();
    this._refreshBodyCollider();
  }
}
