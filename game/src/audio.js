// audio.js — every sound is synthesised with WebAudio: a puttering kart
// engine that follows your speed, a breezy pentatonic festival loop, and
// one-shot effects for pickups, boosts, hits, countdown and the finish.
// Nothing loads over the network; audio starts on the first user gesture.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.step = 0;
  }

  /** Create/resume the context. Safe to call on every gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
      this.#startEngine();
      this.#startMusic();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  #startEngine() {
    const c = this.ctx;
    this.engineOsc = c.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineSub = c.createOscillator();
    this.engineSub.type = 'square';
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900; filter.Q.value = 2;
    this.engineGain = c.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter); this.engineSub.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineSub.start();
  }

  /** speedRatio 0..1.15, racing false fades the engine out. */
  setEngine(speedRatio, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedRatio * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.06);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedRatio * 0.05 : 0, t, 0.12);
  }

  #startMusic() {
    // Pentatonic festival loop: plucked melody over a soft bass pulse.
    const melody = [523, 587, 659, 784, 659, 587, 523, 440, 523, 659, 784, 880, 784, 659, 587, 523];
    const bass = [131, 0, 196, 0, 147, 0, 196, 0, 131, 0, 196, 0, 175, 0, 196, 0];
    const tick = () => {
      if (!this.ctx) return;
      const i = this.step % 16;
      this.#pluck(melody[i], 0.16, 0.10);
      if (bass[i]) this.#pluck(bass[i], 0.30, 0.13, 'triangle');
      if (i % 4 === 2) this.#noise(0.03, 0.015, 6000);
      this.step++;
      this.musicTimer = setTimeout(tick, 235);
    };
    tick();
  }

  #pluck(freq, dur, vol, type = 'sine') {
    const c = this.ctx, t = c.currentTime;
    const osc = c.createOscillator(), gain = c.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  #noise(dur, vol, cutoff = 1200) {
    const c = this.ctx, t = c.currentTime;
    const len = Math.max(1, (c.sampleRate * dur) | 0);
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buffer;
    const filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = cutoff;
    const gain = c.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t);
  }

  #sweep(from, to, dur, vol, type = 'sine') {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const osc = c.createOscillator(), gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  pickup() { this.#pluck(880, 0.14, 0.16); setTimeout(() => this.#pluck(1318, 0.2, 0.16), 70); }
  boost() { this.#sweep(300, 1400, 0.45, 0.16, 'sawtooth'); this.#noise(0.4, 0.05, 3000); }
  shield() { this.#sweep(600, 900, 0.25, 0.12, 'triangle'); }
  slick() { this.#sweep(500, 180, 0.3, 0.12, 'sine'); }
  rocket() { this.#sweep(500, 2200, 0.5, 0.12, 'sawtooth'); }
  hit() { this.#noise(0.35, 0.22, 700); this.#sweep(220, 60, 0.35, 0.18, 'square'); }
  bump() { this.#noise(0.12, 0.14, 500); }
  drift() { this.#noise(0.18, 0.035, 4500); }
  count(final) { this.#pluck(final ? 1046 : 659, final ? 0.55 : 0.22, 0.2, 'square'); }
  lap() { this.#pluck(784, 0.16, 0.16); setTimeout(() => this.#pluck(1046, 0.24, 0.16), 110); }
  finish() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      setTimeout(() => this.#pluck(f, 0.4, 0.18, 'triangle'), i * 140));
  }
  click() { this.#pluck(740, 0.08, 0.12); }
}
