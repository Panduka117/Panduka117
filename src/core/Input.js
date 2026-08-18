// =====================================================================
//  Input - keeps track of which keys are held and how the mouse moved.
// ---------------------------------------------------------------------
//  Everything else in the game asks THIS file "is forward held down?"
//  rather than listening to the keyboard itself. That keeps key
//  bindings in one place so they are easy to change later.
// =====================================================================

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
    };

    // How far the mouse moved since the last frame. Reset every frame.
    this.mouseDX = 0;
    this.mouseDY = 0;

    this.pointerLocked = false;

    // Which physical key maps to which action.
    // 'KeyW' style codes are used so the game works on non-QWERTY keyboards.
    this._keyMap = {
      KeyW: 'forward',  ArrowUp:    'forward',
      KeyS: 'back',     ArrowDown:  'back',
      KeyA: 'left',     ArrowLeft:  'left',
      KeyD: 'right',    ArrowRight: 'right',
      ShiftLeft: 'run', ShiftRight: 'run',
      Space: 'jump',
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
  }

  requestPointerLock() {
    if (!this.pointerLocked) this.dom.requestPointerLock();
  }

  // If the window loses focus we must forget held keys, otherwise the
  // player keeps walking forever after alt-tabbing away.
  releaseAllKeys() {
    for (const key of Object.keys(this.actions)) this.actions[key] = false;
  }

  // Called once at the end of every frame: mouse movement is a
  // "how much since last frame" value, so it must be cleared each frame.
  endFrame() {
    this.mouseDX = 0;
    this.mouseDY = 0;
  }
}
