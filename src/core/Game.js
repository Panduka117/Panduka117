import * as THREE from 'three';
import { Input } from './Input.js';
import { CollisionWorld } from './Collision.js';
import { Player } from '../player/Player.js';
import { Colony } from '../world/Colony.js';
import { createSky } from '../world/Sky.js';
import { createFiringRange } from '../world/Targets.js';
import { Weapon } from '../weapon/Weapon.js';
import { ViewModel } from '../weapon/ViewModel.js';
import { Impacts } from '../weapon/Impacts.js';
import { Audio } from '../audio/Audio.js';
import { Creature } from '../creature/Creature.js';
import { TouchControls, isTouchDevice } from './TouchControls.js';
import { PLAYER, WORLD, QUALITY, WEAPON } from '../config.js';

const WEAPON_DAMAGE = WEAPON.damage;
const WEAPON_RELOAD_TIME = WEAPON.reloadTime;

// =====================================================================
//  Game - wires everything together and runs the main loop.
// ---------------------------------------------------------------------
//  The "main loop" runs about 60 times a second. Each time round it:
//    1. works out how long the last frame took  (dt)
//    2. updates the player
//    3. draws the scene
// =====================================================================

export class Game {
  constructor(canvas) {
    this.canvas = canvas;

    // Phones and tablets get reduced settings so the frame rate stays
    // playable. See QUALITY in config.js.
    this.isTouch = isTouchDevice();
    this.quality = this.isTouch ? QUALITY.mobile : QUALITY.desktop;

    // --- Renderer: the thing that actually draws pixels ---
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    // Cap the pixel ratio: on a 4K or Retina screen, rendering at full
    // native resolution can quarter the frame rate for little visual gain.
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, this.quality.maxPixelRatio)
    );
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = WORLD.exposure;

    // --- Scene: the container holding everything in the world ---
    this.scene = new THREE.Scene();

    // --- Camera: the player's eyes ---
    // 75 degrees is a comfortable first-person field of view. Lower
    // feels zoomed-in and claustrophobic; higher looks fish-eyed.
    this.camera = new THREE.PerspectiveCamera(
      75, window.innerWidth / window.innerHeight, 0.1, 600
    );

    // --- Systems ---
    this.input = new Input(canvas);
    this.collision = new CollisionWorld();
    this.touch = new TouchControls(this.input, document.body);
    this.touch.setVisible(false); // shown once the player starts
    this.player = new Player(this.camera, this.input, this.collision);

    createSky(this.scene);
    this.colony = new Colony(this.scene, this.collision, this.quality);
    this.colony.build();

    // The camera is added to the scene so the muzzle light, which is
    // parented to it, illuminates the world when the weapon fires.
    this.scene.add(this.camera);

    // --- Weapon ---
    this.audio = new Audio();
    this.impacts = new Impacts(this.scene);
    this.weapon = new Weapon(this.camera, this.collision, this.audio);
    this.viewModel = new ViewModel(
      this.camera, window.innerWidth / window.innerHeight
    );

    this.targets = createFiringRange(this.scene);

    // --- The creature ---
    this.creature = new Creature(this.scene, this.collision, this.player);

    // Its hit zones satisfy the same contract as the practice targets,
    // so the weapon takes them both in one flat list and needs no
    // knowledge that a creature exists.
    this.weapon.targets = [...this.targets, ...this.creature.hitZones];

    this._wireWeapon();
    this._wireCreature();

    this.clock = new THREE.Clock();
    this.targetsDestroyed = 0;
    this.running = false;
    this._lookScratch = { x: 0, y: 0 };

    this._bindWindowEvents();
  }

  // ------------------------------------------------------------------
  //  Connect the weapon's logic to its sound and visual effects.
  //  The Weapon itself knows nothing about either — it just announces
  //  what happened and these callbacks react.
  // ------------------------------------------------------------------
  _wireWeapon() {
    this.weapon.onShoot = () => {
      this.audio.playShot();
      this.viewModel.onShot();
    };

    this.weapon.onHit = (hit) => {
      // The creature, practice targets and walls all react differently.
      if (hit.type === 'target' && hit.target && hit.target.kind === 'creature') {
        const zone = hit.target;
        const armoured = zone.multiplier < 1;
        zone.takeDamage(WEAPON_DAMAGE);
        // Sparks off armour, a darker splash in the soft gaps, so the
        // feedback matches what the player just heard.
        this.impacts.spawn(hit.point, hit.normal,
                           armoured ? 0xfff0c4 : 0x7fe4ff);
        this.audio.playCreatureHit(armoured);

      } else if (hit.type === 'target' && hit.target) {
        const destroyed = hit.target.takeDamage(WEAPON_DAMAGE);
        this.impacts.spawn(hit.point, hit.normal, 0x9ff4ef);
        if (destroyed) {
          this.targetsDestroyed++;
          this.audio.playTargetBreak();
        } else {
          this.audio.playImpact(hit.distance);
        }
      } else {
        this.impacts.spawn(hit.point, hit.normal);
        this.audio.playImpact(hit.distance);
      }
    };

    this.weapon.onDryFire = () => this.audio.playDryFire();
    this.weapon.onReloadStart = () => this.audio.playReloadSequence();
  }

  // ------------------------------------------------------------------
  //  Connect the creature to sound and to the player's health.
  // ------------------------------------------------------------------
  _wireCreature() {
    const c = this.creature;

    c.onRoar = () => this.audio.playRoar();
    c.onFootstep = (dist, scale) => this.audio.playFootstep(dist, scale);
    c.onDeath = () => this.audio.playCreatureDeath();
    c.onAttackLands = (damage) => this.player.takeDamage(damage);

    this.player.onDamaged = () => {
      this.audio.playPlayerHurt();
      this.damageFlash = 1;   // read by the HUD for the red vignette
    };

    this.damageFlash = 0;
  }

  _bindWindowEvents() {
    window.addEventListener('resize', () => {
      const aspect = window.innerWidth / window.innerHeight;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      if (this.viewModel) this.viewModel.setAspect(aspect);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // If the player alt-tabs away, forget any held keys so they do not
    // come back to find themselves sprinting into a wall.
    window.addEventListener('blur', () => this.input.releaseAllKeys());
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    this._loop();
  }

  _loop = () => {
    requestAnimationFrame(this._loop);

    // dt = "delta time": how many seconds the previous frame took.
    // Multiplying movement by dt is what makes the game run at the same
    // speed on a fast gaming PC and a slow laptop.
    let dt = this.clock.getDelta();

    // Safety clamp: if the player tabs away for 10 seconds, dt would be
    // enormous and they would teleport through walls on return.
    dt = Math.min(dt, 0.05);

    // --- Weapon input ---
    if (this.input.wantsFire()) this.weapon.pullTrigger();
    else this.weapon.releaseTrigger();
    if (this.input.wantsReload()) this.weapon.startReload();

    this.weapon.update(dt);

    // Hand the weapon's kick to the player, who applies it to the view.
    this.player.recoilPitch = this.weapon.recoilPitch;
    this.player.recoilYaw = this.weapon.recoilYaw;

    this.player.update(dt);

    // The view model needs to know how the player is moving, so it can
    // sway and bob convincingly.
    const look = this.input.getLookDelta(this._lookScratch);
    this.viewModel.update(dt, {
      lookDeltaX: look.x,
      lookDeltaY: look.y,
      speed: Math.hypot(this.player.velocity.x, this.player.velocity.z),
      grounded: this.player.grounded,
      running: this.player.isRunning,
      reloadProgress: this.weapon.reloading
        ? 1 - (this.weapon.reloadTimer / WEAPON_RELOAD_TIME) : 0,
    });

    this.creature.update(dt);
    this.impacts.update(dt);
    for (const t of this.targets) t.update(dt);

    // The red edge flash after taking a hit fades out over ~1 second.
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 1.6);

    this.input.endFrame();

    // --- Draw the world, then the weapon on top of it ---
    // Clearing only the DEPTH between the two passes means the weapon
    // is drawn over whatever is behind it, so the barrel can never
    // poke through a wall the player is standing against.
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.viewModel.scene, this.viewModel.camera);
    this.renderer.autoClear = true;

    if (this._onFrame) this._onFrame(dt);
  };

  // Lets main.js hook in the debug readout without Game needing to
  // know anything about the HTML page.
  onFrame(callback) {
    this._onFrame = callback;
  }

  resetPlayer() {
    this.player.position.set(PLAYER.spawn.x, PLAYER.spawn.y, PLAYER.spawn.z);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = PLAYER.spawnYaw;
    this.player.pitch = 0;
  }
}
