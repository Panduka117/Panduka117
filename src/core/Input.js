// =====================================================================
//  Input - keeps track of which keys are held and how the mouse moved.
// ---------------------------------------------------------------------
//  Everything else in the game asks THIS file "is forward held down?"
//  rather than listening to the keyboard itself. That keeps key
//  bindings in one place so they are easy to change later.
// =====================================================================

import { PLAYER } from '../config.js';

export class Input {
  constructor(domElement) {
    this.dom = domElement;

    // Which named actions are currently held down.
    this.actions = {
      forward: false,
      back:    false,
      left:    false,
      right:   false,
      run:     false,
      jump:    false,
      fire:    false,
      reload:  false,
    };

    // How far the mouse/finger moved since the last frame. Reset every frame.
    this.mouseDX = 0;
    this.mouseDY = 0;

    // Same idea, but in screen pixels dragged by a finger. Kept separate
    // from the mouse because touch needs its own sensitivity.
    this.touchLookDX = 0;
    this.touchLookDY = 0;

    this.pointerLocked = false;

    // Set by TouchControls when a thumbstick is in use. Keeping it here
    // means the Player only ever asks Input "which way do I go?" and
    // never needs to know whether a keyboard or a thumb is driving it.
    this.touch = null;

    // Which physical key maps to which action.
    // 'KeyW' style codes are used so the game works on non-QWERTY keyboards.
    this._keyMap = {
      KeyW: 'forward',  ArrowUp:    'forward',
      KeyS: 'back',     ArrowDown:  'back',
      KeyA: 'left',     ArrowLeft:  'left',
      KeyD: 'right',    ArrowRight: 'right',
      ShiftLeft: 'run', ShiftRight: 'run',
      Space: 'jump',
      KeyR: 'reload',
    };

    this._bind();
  }

  _bind() {
    // --- Keyboard ---
    window.addEventListener('keydown', (e) => {
      const action = this._keyMap[e.code];
      if (action) {
        this.actions[action] = true;
        e.preventDefault(); // stops Space from scrolling the page
      }
    });

    window.addEventListener('keyup', (e) => {
      const action = this._keyMap[e.code];
      if (action) {
        this.actions[action] = false;
        e.preventDefault();
      }
    });

    // --- Mouse look ---
    // Browsers only give unlimited mouse movement while the pointer is
    // "locked" (hidden and captured by the page). That is why the game
    // asks you to click before playing.
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = (document.pointerLockElement === this.dom);
      if (!this.pointerLocked) this.releaseAllKeys();
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      this.mouseDX += e.movementX || 0;
      this.mouseDY += e.movementY || 0;
    });

    // --- Trigger ---
    // Only while the pointer is locked, so clicking the start overlay
    // does not also fire a round.
    document.addEventListener('mousedown', (e) => {
      if (this.pointerLocked && e.button === 0) this.actions.fire = true;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.actions.fire = false;
    });
  }

  requestPointerLock() {
    if (!this.pointerLocked) this.dom.requestPointerLock();
  }

  // If the window loses focus we must forget held keys, otherwise the
  // player keeps walking forever after alt-tabbing away.
  releaseAllKeys() {
    for (const key of Object.keys(this.actions)) this.actions[key] = false;
    if (this.touch) this.touch.reset();
  }

  // ------------------------------------------------------------------
  //  Look
  // ------------------------------------------------------------------
  //  Returns how far the view should turn this frame, in RADIANS,
  //  combining mouse and touch. Converting to radians here means the
  //  camera code does not care which device produced the movement.
  // ------------------------------------------------------------------
  getLookDelta(out) {
    out.x = this.mouseDX * PLAYER.mouseSensitivity
          + this.touchLookDX * PLAYER.touchLookSensitivity;
    out.y = this.mouseDY * PLAYER.mouseSensitivity
          + this.touchLookDY * PLAYER.touchLookSensitivity;
    return out;
  }

  // ------------------------------------------------------------------
  //  Analog movement
  // ------------------------------------------------------------------
  //  Returns which way the player wants to move, as a pair of numbers
  //  between -1 and 1:
  //      x = strafe  (-1 left,    +1 right)
  //      y = forward (-1 back,    +1 forward)
  //
  //  A keyboard can only ever produce -1, 0 or 1. A thumbstick produces
  //  everything in between, which is why this is not just a set of
  //  true/false flags.
  // ------------------------------------------------------------------
  getMoveVector(out) {
    // A thumbstick in use always wins over the keyboard.
    if (this.touch && this.touch.stickActive) {
      out.x = this.touch.moveX;
      out.y = this.touch.moveY;
      return out;
    }

    let x = 0, y = 0;
    if (this.actions.forward) y += 1;
    if (this.actions.back)    y -= 1;
    if (this.actions.right)   x += 1;
    if (this.actions.left)    x -= 1;

    // Normalising stops diagonal movement being ~1.4x faster.
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }

    out.x = x; out.y = y;
    return out;
  }

  // Is the player sprinting? Shift on a keyboard, or pushing the
  // thumbstick right out to the edge on a touchscreen.
  isRunning() {
    if (this.touch && this.touch.stickActive) return this.touch.running;
    return this.actions.run;
  }

  // Should the player jump this frame?
  wantsJump() {
    return this.actions.jump || !!(this.touch && this.touch.jumpHeld);
  }

  // Is the trigger held?
  wantsFire() {
    return this.actions.fire || !!(this.touch && this.touch.fireHeld);
  }

  // Is a reload being asked for?
  wantsReload() {
    return this.actions.reload || !!(this.touch && this.touch.reloadHeld);
  }

  // Called once at the end of every frame: mouse movement is a
  // "how much since last frame" value, so it must be cleared each frame.
  endFrame() {
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.touchLookDX = 0;
    this.touchLookDY = 0;
  }
}
