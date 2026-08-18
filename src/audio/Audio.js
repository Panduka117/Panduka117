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

  // ==================================================================
  //  CREATURE SOUNDS
  // ==================================================================

  // A pitched voice with a wobble in it, used for the roar. Sawtooth
  // has far more harmonics than a sine, which is what makes it read as
  // an animal rather than a synthesiser tone.
  _voice({ start, duration, gain, freq, freqEnd, type = 'sawtooth', wobble = 0 }) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);

    // Growl: a slow tremble on top of the pitch.
    if (wobble > 0) {
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 11 + Math.random() * 8;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = wobble;
      lfo.connect(lfoGain).connect(osc.frequency);
      lfo.start(start); lfo.stop(start + duration + 0.05);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, start);
    filter.frequency.exponentialRampToValueAtTime(300, start + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + duration * 0.14);
    env.gain.setValueAtTime(gain, start + duration * 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(filter).connect(env).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  // The roar. Three layers again: a subsonic rumble you feel more than
  // hear, the growl itself, and a rasp of breath over the top.
  playRoar() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const v = 0.92 + Math.random() * 0.16;

    this._thump({ start: t, duration: 1.5, gain: 0.55, freq: 58 * v, freqEnd: 32 });
    this._voice({ start: t + 0.03, duration: 1.35, gain: 0.5,
                  freq: 132 * v, freqEnd: 68 * v, wobble: 26 });
    this._voice({ start: t + 0.06, duration: 1.2, gain: 0.22,
                  freq: 196 * v, freqEnd: 96 * v, type: 'square', wobble: 14 });
    // Breath rasp.
    this._noiseBurst({ start: t + 0.05, duration: 1.1, gain: 0.16,
                       type: 'bandpass', freq: 760, freqEnd: 260, q: 0.7 });
  }

  // A footfall. Quieter with distance, and heavier for a bigger animal.
  playFootstep(distance = 10, scale = 5) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const falloff = Math.max(0.05, 1 - distance / 45);
    const weight = scale / 5;

    this._thump({ start: t, duration: 0.22 * weight, gain: 0.5 * falloff,
                  freq: 90 / weight, freqEnd: 34 });
    // Grit and rubble under the foot.
    this._noiseBurst({ start: t, duration: 0.16, gain: 0.18 * falloff,
                       type: 'lowpass', freq: 900, freqEnd: 200 });
  }

  // A round striking the creature.
  //
  //  Armoured plate rings; the soft gaps thud. The player can hear
  //  whether a shot was well placed without looking at a number.
  playCreatureHit(armoured) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (armoured) {
      // Ricochet off stone plate: bright, ringing, unsatisfying.
      this._noiseBurst({ start: t, duration: 0.20, gain: 0.34,
                         type: 'bandpass', freq: 2900 + Math.random() * 900, q: 9 });
      this._noiseBurst({ start: t, duration: 0.07, gain: 0.22,
                         type: 'highpass', freq: 4200 });
    } else {
      // Into the gaps: wet, low, meaty.
      this._noiseBurst({ start: t, duration: 0.14, gain: 0.40,
                         type: 'lowpass', freq: 1100, freqEnd: 260 });
      this._thump({ start: t, duration: 0.13, gain: 0.32, freq: 190, freqEnd: 62 });
    }
  }

  // The death: a long collapsing groan with rockfall underneath it.
  playCreatureDeath() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this._voice({ start: t, duration: 2.1, gain: 0.5,
                  freq: 124, freqEnd: 38, wobble: 18 });
    this._thump({ start: t, duration: 2.0, gain: 0.45, freq: 62, freqEnd: 24 });
    // The body hitting the ground, a beat later.
    this._thump({ start: t + 1.0, duration: 0.5, gain: 0.6, freq: 74, freqEnd: 28 });
    this._noiseBurst({ start: t + 1.0, duration: 0.8, gain: 0.3,
                       type: 'lowpass', freq: 1500, freqEnd: 180 });
  }

  // The player being hit: a dull impact plus a brief ringing, which is
  // the standard shorthand for "that hurt".
  playPlayerHurt() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this._thump({ start: t, duration: 0.28, gain: 0.6, freq: 150, freqEnd: 44 });
    this._noiseBurst({ start: t, duration: 0.18, gain: 0.3,
                       type: 'lowpass', freq: 800, freqEnd: 160 });
    this._voice({ start: t + 0.02, duration: 0.7, gain: 0.09,
                  freq: 1400, freqEnd: 1200, type: 'sine' });
  }

  setVolume(v) { if (this.master) this.master.gain.value = v; }
}
