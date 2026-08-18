import { PLAYER } from '../config.js';

// =====================================================================
//  TouchControls - thumbstick, drag-to-look and buttons for tablets.
// ---------------------------------------------------------------------
//  LAYOUT (tablet held in landscape):
//
//     +--------------------------------------------------+
//     |                                        [ full ]  |
//     |                                                  |
//     |   LEFT HALF                    RIGHT HALF        |
//     |   drag to walk                 drag to look      |
//     |   (a thumbstick appears                          |
//     |    wherever you touch)                   (JUMP)  |
//     +--------------------------------------------------+
//
//  Both halves work AT THE SAME TIME - you can walk and look with two
//  thumbs at once. That is what the "identifier" tracking below is for:
//  every finger the screen reports gets its own id, and we remember
//  which finger is doing which job.
// =====================================================================

const STICK_RADIUS = 62;  // pixels from centre to full tilt
const DEAD_ZONE    = 7;   // ignore tiny wobbles below this many pixels

export class TouchControls {
  constructor(input, container) {
    this.input = input;
    this.container = container;

    // --- State the Player reads (via Input) ---
    this.stickActive = false;
    this.moveX = 0;      // -1 (left)  .. +1 (right)
    this.moveY = 0;      // -1 (back)  .. +1 (forward)
    this.magnitude = 0;  //  0 (still) ..  1 (full tilt)
    this.running = false;
    this.jumpHeld = false;
    this.fireHeld = false;
    this.reloadHeld = false;

    // --- Which finger is doing what ---
    this.stickId = null;   // the finger driving the thumbstick
    this.lookId  = null;   // the finger looking around
    this.buttonIds = new Map(); // finger id -> button name

    this.stickOrigin = { x: 0, y: 0 };

    this._buildUI();
    this._bind();

    // Hand ourselves to Input, so the Player can read us without
    // knowing that touchscreens exist at all.
    input.touch = this;
  }

  // ------------------------------------------------------------------
  //  Build the on-screen controls
  // ------------------------------------------------------------------
  _buildUI() {
    const make = (cls, parent, text) => {
      const el = document.createElement('div');
      el.className = cls;
      if (text) el.textContent = text;
      (parent || this.container).appendChild(el);
      return el;
    };

    this.root = make('tc-root');

    // Thumbstick (hidden until a thumb lands on the left half).
    this.stickBase  = make('tc-stick-base', this.root);
    this.stickThumb = make('tc-stick-thumb', this.root);
    this._showStick(false);

    // FIRE is the big one, sitting under the right thumb where it
    // naturally rests. JUMP and RELOAD flank it.
    this.fireBtn = make('tc-btn tc-fire', this.root, 'FIRE');
    this.fireBtn.dataset.touchBtn = 'fire';

    this.jumpBtn = make('tc-btn tc-jump', this.root, 'JUMP');
    this.jumpBtn.dataset.touchBtn = 'jump';

    this.reloadBtn = make('tc-btn tc-reload', this.root, 'RELOAD');
    this.reloadBtn.dataset.touchBtn = 'reload';

    // Fullscreen toggle — tablets waste a lot of screen on browser
    // chrome, and the address bar can also intercept edge swipes.
    this.fsBtn = make('tc-btn tc-fs', this.root, '⛶');
    this.fsBtn.dataset.touchBtn = 'fullscreen';
  }

  _showStick(visible) {
    const d = visible ? 'block' : 'none';
    this.stickBase.style.display = d;
    this.stickThumb.style.display = d;
  }

  setVisible(visible) {
    this.root.style.display = visible ? 'block' : 'none';
  }

  // ------------------------------------------------------------------
  //  Touch event handling
  // ------------------------------------------------------------------
  _bind() {
    // passive:false is required so that preventDefault() actually works.
    // Without it the browser will scroll the page, bounce at the edges,
    // and zoom on double-tap while you are trying to play.
    const opts = { passive: false };
    this.container.addEventListener('touchstart',  (e) => this._onStart(e),  opts);
    this.container.addEventListener('touchmove',   (e) => this._onMove(e),   opts);
    this.container.addEventListener('touchend',    (e) => this._onEnd(e),    opts);
    this.container.addEventListener('touchcancel', (e) => this._onEnd(e),    opts);
  }

  _onStart(e) {
    for (const t of e.changedTouches) {
      // Did this finger land on a button?
      const btn = t.target instanceof Element
        ? t.target.closest('[data-touch-btn]') : null;

      if (btn) {
        const name = btn.dataset.touchBtn;
        this.buttonIds.set(t.identifier, name);
        btn.classList.add('tc-pressed');
        if (name === 'jump')   this.jumpHeld = true;
        if (name === 'fire')   this.fireHeld = true;
        if (name === 'reload') this.reloadHeld = true;
        if (name === 'fullscreen') this._toggleFullscreen();
        continue;
      }

      const leftHalf = t.clientX < window.innerWidth * 0.5;

      if (leftHalf && this.stickId === null) {
        // Start a thumbstick right where the thumb landed, rather than
        // in a fixed corner. You never have to look down to find it.
        this.stickId = t.identifier;
        this.stickActive = true;
        this.stickOrigin.x = t.clientX;
        this.stickOrigin.y = t.clientY;
        this._showStick(true);
        this._layoutStick(t.clientX, t.clientY);
      } else if (this.lookId === null) {
        this.lookId = t.identifier;
        this.lookLast = { x: t.clientX, y: t.clientY };
      }
    }
    e.preventDefault();
  }

  _onMove(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === this.stickId) {
        this._updateStick(t.clientX, t.clientY);
      } else if (t.identifier === this.lookId) {
        // Feed the drag straight into Input as a look delta. The Player
        // adds this to the mouse delta, so both control schemes end up
        // going through exactly the same camera code.
        this.input.touchLookDX += t.clientX - this.lookLast.x;
        this.input.touchLookDY += t.clientY - this.lookLast.y;
        this.lookLast.x = t.clientX;
        this.lookLast.y = t.clientY;
      }
    }
    e.preventDefault();
  }

  _onEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === this.stickId) {
        this.stickId = null;
        this.stickActive = false;
        this.moveX = this.moveY = this.magnitude = 0;
        this.running = false;
        this._showStick(false);
      } else if (t.identifier === this.lookId) {
        this.lookId = null;
      } else if (this.buttonIds.has(t.identifier)) {
        const name = this.buttonIds.get(t.identifier);
        this.buttonIds.delete(t.identifier);
        if (name === 'jump') {
          this.jumpHeld = false;
          this.jumpBtn.classList.remove('tc-pressed');
        }
        if (name === 'fire') {
          this.fireHeld = false;
          this.fireBtn.classList.remove('tc-pressed');
        }
        if (name === 'reload') {
          this.reloadHeld = false;
          this.reloadBtn.classList.remove('tc-pressed');
        }
        if (name === 'fullscreen') this.fsBtn.classList.remove('tc-pressed');
      }
    }
    e.preventDefault();
  }

  // ------------------------------------------------------------------
  //  Thumbstick maths
  // ------------------------------------------------------------------
  _updateStick(x, y) {
    let dx = x - this.stickOrigin.x;
    let dy = y - this.stickOrigin.y;
    const dist = Math.hypot(dx, dy);

    if (dist > STICK_RADIUS) {
      // The thumb has travelled past the edge of the stick. Drag the
      // whole stick along after it, so a long swipe keeps working
      // instead of pinning at full tilt in the wrong direction.
      const pull = dist - STICK_RADIUS;
      this.stickOrigin.x += (dx / dist) * pull;
      this.stickOrigin.y += (dy / dist) * pull;
      dx = (dx / dist) * STICK_RADIUS;
      dy = (dy / dist) * STICK_RADIUS;
    }

    const clamped = Math.min(dist, STICK_RADIUS);

    if (clamped < DEAD_ZONE) {
      this.moveX = this.moveY = this.magnitude = 0;
      this.running = false;
    } else {
      this.moveX = dx / STICK_RADIUS;
      this.moveY = -dy / STICK_RADIUS; // screen Y grows downwards
      this.magnitude = clamped / STICK_RADIUS;
      // Push the stick right out to the edge to sprint.
      this.running = this.magnitude >= PLAYER.touchRunThreshold;
    }

    this.stickBase.classList.toggle('tc-running', this.running);
    this._layoutStick(this.stickOrigin.x + dx, this.stickOrigin.y + dy);
  }

  _layoutStick(thumbX, thumbY) {
    this.stickBase.style.transform =
      `translate(${this.stickOrigin.x}px, ${this.stickOrigin.y}px) translate(-50%, -50%)`;
    this.stickThumb.style.transform =
      `translate(${thumbX}px, ${thumbY}px) translate(-50%, -50%)`;
  }

  // ------------------------------------------------------------------
  _toggleFullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
      // Safari on iPad uses a prefixed name.
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) req.call(el).catch(() => {});
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document).catch(() => {});
    }
  }

  // Called if the game loses focus, so the player does not keep walking.
  reset() {
    this.stickId = this.lookId = null;
    this.stickActive = false;
    this.moveX = this.moveY = this.magnitude = 0;
    this.running = false;
    this.jumpHeld = false;
    this.fireHeld = false;
    this.reloadHeld = false;
    this.buttonIds.clear();
    this._showStick(false);
    for (const b of [this.jumpBtn, this.fireBtn, this.reloadBtn]) {
      b.classList.remove('tc-pressed');
    }
  }
}

// Is this a touch-first device? `pointer: coarse` is the standard test:
// it asks the browser whether the main pointing device is imprecise
// (a finger) rather than precise (a mouse).
export function isTouchDevice() {
  return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      || navigator.maxTouchPoints > 0;
}
