import { Game } from './core/Game.js';

// =====================================================================
//  main.js - the entry point. Starts the game and connects it to the
//  HTML page (the click-to-play overlay and the debug readout).
// =====================================================================

const canvas   = document.getElementById('game');
const overlay  = document.getElementById('overlay');
const crosshair = document.getElementById('crosshair');
const debugBox = document.getElementById('debug');

const game = new Game(canvas);
game.start();

// ---------------------------------------------------------------------
//  Pointer lock: the browser will not let us capture the mouse until
//  the user clicks, so we show an overlay until they do.
// ---------------------------------------------------------------------
function showHUD(visible) {
  crosshair.classList.toggle('hud-hidden', !visible);
  debugBox.classList.toggle('hud-hidden', !visible);
}

overlay.addEventListener('click', () => {
  game.input.requestPointerLock();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  overlay.classList.toggle('hidden', locked);
  showHUD(locked);
});

// ---------------------------------------------------------------------
//  Debug keys (development only — these will not exist in the final game)
// ---------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyR') game.resetPlayer();
});

// ---------------------------------------------------------------------
//  Debug readout
// ---------------------------------------------------------------------
const el = {
  fps: document.getElementById('dbg-fps'),
  pos: document.getElementById('dbg-pos'),
  spd: document.getElementById('dbg-spd'),
  gnd: document.getElementById('dbg-gnd'),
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

  if (uiTimer < 0.1) return; // only refresh the text 10x a second
  uiTimer = 0;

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
