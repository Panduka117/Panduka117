import * as THREE from 'three';
import { Input } from './Input.js';
import { CollisionWorld } from './Collision.js';
import { Player } from '../player/Player.js';
import { Colony } from '../world/Colony.js';
import { createSky } from '../world/Sky.js';
import { TouchControls, isTouchDevice } from './TouchControls.js';
import { PLAYER, WORLD, QUALITY } from '../config.js';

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

    this.clock = new THREE.Clock();
    this.running = false;

    this._bindWindowEvents();
  }

  _bindWindowEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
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

    this.player.update(dt);
    this.input.endFrame();

    this.renderer.render(this.scene, this.camera);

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
