import { Game } from './core/Game.js';

// =====================================================================
//  main.js - the entry point. Starts the game and connects it to the
//  HTML page (the click-to-play overlay and the debug readout).
// =====================================================================

const canvas   = document.getElementById('game');
const overlay  = document.getElementById('overlay');
const crosshair = document.getElementById('crosshair');
const debugBox = document.getElementById('debug');
const ammoBox  = document.getElementById('ammo');
const healthBox = document.getElementById('health');
const bossBox  = document.getElementById('boss');
const vignette = document.getElementById('vignette');
const deadScreen = document.getElementById('dead-screen');

const game = new Game(canvas);
game.start();

// ---------------------------------------------------------------------
//  Starting the game
// ---------------------------------------------------------------------
//  Desktop and touch start differently:
//
//    Desktop - the browser will not hand us unlimited mouse movement
//              until the user clicks, so we ask for "pointer lock".
//    Touch   - there is no pointer to lock. Tapping simply hides the
//              overlay and shows the on-screen controls.
// ---------------------------------------------------------------------
function showHUD(visible) {
  crosshair.classList.toggle('hud-hidden', !visible);
  debugBox.classList.toggle('hud-hidden', !visible);
  ammoBox.classList.toggle('hud-hidden', !visible);
  healthBox.classList.toggle('hud-hidden', !visible);
  game.touch.setVisible(visible && game.isTouch);
}

function startGame() {
  // Browsers block audio until the player interacts with the page, so
  // the sound system is switched on by the very same tap or click that
  // starts the game.
  game.audio.init();

  if (game.isTouch) {
    overlay.classList.add('hidden');
    showHUD(true);
  } else {
    game.input.requestPointerLock();
  }
}

// `touchend` is handled as well as `click`, because on some tablets a
// tap does not reliably produce a click on an element that is about to
// be hidden.
overlay.addEventListener('click', startGame);
overlay.addEventListener('touchend', (e) => { e.preventDefault(); startGame(); });

document.addEventListener('pointerlockchange', () => {
  if (game.isTouch) return;
  const locked = document.pointerLockElement === canvas;
  overlay.classList.toggle('hidden', locked);
  showHUD(locked);
});

// Tell the page which control scheme to describe in the overlay.
document.body.classList.add(game.isTouch ? 'is-touch' : 'is-desktop');

// ---------------------------------------------------------------------
//  Debug keys (development only — these will not exist in the final game)
// ---------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  // R is the reload key, so the debug respawn moved to P.
  if (e.code === 'KeyP') game.resetPlayer();
  if (e.code === 'KeyB') game.weapon.toggleFireMode();
});

// ---------------------------------------------------------------------
//  Debug readout
// ---------------------------------------------------------------------
const el = {
  fps: document.getElementById('dbg-fps'),
  pos: document.getElementById('dbg-pos'),
  spd: document.getElementById('dbg-spd'),
  gnd: document.getElementById('dbg-gnd'),
  mag: document.getElementById('ammo-mag'),
  reserve: document.getElementById('ammo-reserve'),
  mode: document.getElementById('ammo-mode'),
  reloads: document.getElementById('ammo-reloads'),
  status: document.getElementById('ammo-status'),
  healthFill: document.getElementById('health-fill'),
  healthValue: document.getElementById('health-value'),
  bossFill: document.getElementById('boss-fill'),
  deadHint: document.getElementById('dead-hint'),
};

let fpsAccum = 0, fpsFrames = 0, fpsDisplay = 0, uiTimer = 0;

game.onFrame((dt) => {
  // Average the frame rate over a short window, otherwise the number
  // flickers too fast to read.
  fpsAccum += dt; fpsFrames++;
  uiTimer += dt;

  if (fpsAccum >= 0.4) {
    fpsDisplay = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0; fpsFrames = 0;
  }

  // The red edge flash is updated every frame; everything else below
  // only needs refreshing ten times a second.
  vignette.style.opacity = game.damageFlash * 0.9;

  if (uiTimer < 0.1) return; // only refresh the text 10x a second
  uiTimer = 0;

  // --- Ammunition ---
  const w = game.weapon;
  el.mag.textContent = w.magazine;
  el.reserve.textContent = `/ ${w.reserve}`;
  el.mode.textContent = w.mode;
  el.reloads.textContent = w.reloadsLeft;

  // Colour the round count by how much trouble you are in.
  el.mag.classList.toggle('low', w.magazine > 0 && w.magazine <= 5);
  el.mag.classList.toggle('empty', w.magazine === 0);

  el.status.textContent = w.reloading ? 'RELOADING'
    : (w.magazine === 0 ? (w.reserve > 0 ? 'PRESS RELOAD' : 'OUT OF AMMO') : '');

  // Open the crosshair to match the current spread, so the player can
  // see their accuracy degrade during sustained fire.
  const px = 18 + (w.spread - 0.9) * 11;
  crosshair.style.width = `${px}px`;
  crosshair.style.height = `${px}px`;

  // --- Player health ---
  const pl = game.player;
  const hpFrac = pl.health / pl.maxHealth;
  // Scaling a full-width bar is much cheaper for the browser than
  // animating its width, because it never has to re-lay out the page.
  el.healthFill.style.transform = `scaleX(${hpFrac})`;
  el.healthValue.textContent = Math.ceil(pl.health);
  healthBox.classList.toggle('hurt', hpFrac <= 0.6 && hpFrac > 0.25);
  healthBox.classList.toggle('critical', hpFrac <= 0.25);

  // --- Creature health, shown only once it has noticed you ---
  const c = game.creature;
  const engaged = c.aware || !c.alive;
  bossBox.classList.toggle('engaged', engaged);
  bossBox.classList.toggle('dead', !c.alive);
  el.bossFill.style.transform = `scaleX(${c.health / c.maxHealth})`;

  // --- Death ---
  deadScreen.classList.toggle('show', pl.isDead);

  const p = game.player;
  el.fps.textContent = fpsDisplay;
  el.pos.textContent =
    `${p.position.x.toFixed(1)}, ${p.position.y.toFixed(1)}, ${p.position.z.toFixed(1)}`;
  el.spd.textContent =
    `${Math.hypot(p.velocity.x, p.velocity.z).toFixed(1)} m/s` +
    (p.isRunning ? '  [RUN]' : '');
  el.gnd.textContent = p.grounded ? 'grounded' : 'airborne';
});

// Expose the game object for debugging in the browser console.
// Type `game.player.position` in the console (F12) to inspect it.
window.game = game;
