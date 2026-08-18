import { WEAPON } from '../config.js';

// =====================================================================
//  Audio - every sound in the game, generated in code.
// ---------------------------------------------------------------------
//  There are no sound FILES in this project. Each sound is built from
//  scratch by the browser's Web Audio system when it is played.
//
//  WHY DO IT THIS WAY?
//    * It is original work, so there is no question of using someone
//      else's recording.
//    * It adds nothing to the download size, which matters because the
//      whole game ships as a single file for the tablet.
//    * The pitch and timing can vary per shot, so automatic fire does
//      not sound like one clip stuttering.
//
//  ANATOMY OF A RIFLE SHOT (an AK-pattern report has four layers):
//    1. CRACK  - the supersonic snap, very brief, very high frequency
//    2. BODY   - the main blast, a band of filtered noise
//    3. THUMP  - the low-end punch you feel in the chest
//    4. TAIL   - the report slapping back off nearby buildings
//  Layering all four is what makes it read as a rifle rather than a
//  hiss or a beep.
// =====================================================================

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this._noise = null;
  }

  // Browsers refuse to play audio until the user has interacted with
  // the page, so this is called from the same tap that starts the game.
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }

    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = WEAPON.volume;
    this.master.connect(this.ctx.destination);
    this._noise = this._makeNoiseBuffer(1.0);
  }

  get ready() { return this.enabled && this.ctx && this.ctx.state === 'running'; }

  // A second of random values, reused as the raw material for every
  // noise-based sound. Building this once is far cheaper than making a
  // fresh buffer for every shot.
  _makeNoiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Play a burst of noise through a filter, with a volume envelope.
  _noiseBurst({ start, duration, gain, type, freq, q = 1, freqEnd = null }) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, start);
    if (freqEnd !== null) {
      filter.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);
    }
    filter.Q.value = q;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.0015); // instant attack
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter).connect(env).connect(this.master);
    // Start from a random point so repeated shots are never identical.
    src.start(start, Math.random() * 0.5);
    src.stop(start + duration + 0.02);
  }

  // A pitched tone sliding downwards - used for the low punch.
  _thump({ start, duration, gain, freq, freqEnd }) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(env).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  // ------------------------------------------------------------------
  //  THE RIFLE SHOT
  // ------------------------------------------------------------------
  playShot() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const v = 0.94 + Math.random() * 0.12; // per-shot pitch variation

    // 1. CRACK - the supersonic snap.
    this._noiseBurst({ start: t, duration: 0.035, gain: 0.55,
                       type: 'highpass', freq: 3200 * v });

    // 2. BODY - the main blast. Sweeping the bandpass downwards gives
    //    the characteristic bark rather than a flat hiss.
    this._noiseBurst({ start: t, duration: 0.13, gain: 0.95,
                       type: 'bandpass', freq: 1500 * v, freqEnd: 420 * v, q: 0.8 });

    // 3. THUMP - low-end punch.
    this._thump({ start: t, duration: 0.11, gain: 0.8, freq: 165 * v, freqEnd: 48 });

    // 4. TAIL - the report bouncing off the colony buildings. Quiet and
    //    long; it is what places the gun in an environment.
    this._noiseBurst({ start: t + 0.02, duration: 0.34, gain: 0.10,
                       type: 'lowpass', freq: 1800, freqEnd: 300, q: 0.4 });

    // The metallic ring of the bolt cycling.
    this._noiseBurst({ start: t + 0.045, duration: 0.06, gain: 0.10,
                       type: 'bandpass', freq: 2600 * v, q: 6 });
  }

  // ------------------------------------------------------------------
  //  MECHANICAL SOUNDS
  // ------------------------------------------------------------------
  //  Reloading is three noises, not one: the magazine out, the fresh
  //  one in, and the bolt releasing. Spacing them across the reload
  //  makes the wait feel like an action rather than a pause.
  // ------------------------------------------------------------------
  playReloadSequence() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const d = WEAPON.reloadTime;

    // Magazine release - light, high click.
    this._noiseBurst({ start: t + d * 0.06, duration: 0.07, gain: 0.30,
                       type: 'bandpass', freq: 2400, q: 4 });
    // Magazine out - a duller rattle.
    this._noiseBurst({ start: t + d * 0.20, duration: 0.10, gain: 0.22,
                       type: 'bandpass', freq: 900, q: 2 });
    // Fresh magazine seated - the heaviest of the three.
    this._noiseBurst({ start: t + d * 0.62, duration: 0.11, gain: 0.42,
                       type: 'lowpass', freq: 1400, freqEnd: 500 });
    this._thump({ start: t + d * 0.62, duration: 0.08, gain: 0.30,
                  freq: 190, freqEnd: 70 });
    // Bolt released - sharp and metallic, the "ready" cue.
    this._noiseBurst({ start: t + d * 0.88, duration: 0.09, gain: 0.40,
                       type: 'bandpass', freq: 3000, q: 7 });
  }

  // Trigger pulled on an empty magazine.
  playDryFire() {
    if (!this.ready) return;
    this._noiseBurst({ start: this.ctx.currentTime, duration: 0.045,
                       gain: 0.30, type: 'bandpass', freq: 2200, q: 8 });
  }

  // A round striking a surface out in the world.
  playImpact(distance = 10) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const falloff = Math.max(0.06, 1 - distance / WEAPON.maxRange);
    this._noiseBurst({ start: t, duration: 0.09, gain: 0.30 * falloff,
                       type: 'bandpass', freq: 1800 + Math.random() * 1400, q: 1.6 });
    this._thump({ start: t, duration: 0.06, gain: 0.14 * falloff,
                  freq: 220, freqEnd: 90 });
  }

  // A practice target being destroyed.
  playTargetBreak() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this._noiseBurst({ start: t, duration: 0.30, gain: 0.42,
                       type: 'bandpass', freq: 2600, freqEnd: 700, q: 1.2 });
    this._thump({ start: t, duration: 0.22, gain: 0.30, freq: 300, freqEnd: 80 });
  }

  setVolume(v) { if (this.master) this.master.gain.value = v; }
}
