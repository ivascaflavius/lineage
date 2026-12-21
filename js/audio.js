// A quiet generative pad whose voices follow diversity, plus soft cues.
// Nothing starts before the first tap.
const SCALE = [0, 3, 7, 10, 14, 17, 21]; // a minor eleventh, spread wide
const ROOT = 110;
const hz = (semi) => ROOT * 2 ** (semi / 12);

export class Sound {
  constructor() { this.ctx = null; this.on = true; this.voices = []; this.active = false; }

  start() {
    if (this.ctx || !this.on) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    const ctx = this.ctx = new Audio();
    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 700;
    this.filter.connect(this.master);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 0.05; depth.gain.value = 260; lfo.connect(depth).connect(this.filter.frequency); lfo.start();
    this.voices = SCALE.map((semi, i) => {
      const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(this.filter);
      for (const detune of [-5, 6]) {
        const o = ctx.createOscillator();
        o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = hz(semi); o.detune.value = detune + i;
        o.connect(gain); o.start();
      }
      return gain;
    });
    this.setActive(this.active);
  }

  // Playing or not. Fades rather than cutting off.
  setActive(active) {
    this.active = active;
    if (!this.ctx) return;
    const want = active && this.on;
    if (want) this.ctx.resume();
    this.master.gain.setTargetAtTime(want ? 0.5 : 0, this.ctx.currentTime, 0.4);
    clearTimeout(this.sleep);
    if (!want) this.sleep = setTimeout(() => this.ctx.suspend(), 2500);
  }
  setOn(on) { this.on = on; if (on) this.start(); this.setActive(this.active); }

  setDiversity(species) {
    if (!this.ctx) return;
    const n = Math.min(this.voices.length, species ? 1 + species / 7 : 0);
    this.voices.forEach((g, i) => g.gain.setTargetAtTime(0.05 * Math.max(0, Math.min(1, n - i)), this.ctx.currentTime, 1.5));
  }

  note(freq, at, length, volume, type = 'sine') {
    const { ctx } = this, t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq; o.connect(g).connect(this.master);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.start(t); o.stop(t + length + 0.05);
  }
  cue(kind) {
    if (!this.ctx || !this.on || !this.active) return;
    if (kind === 'birth') this.note(hz(24 + SCALE[Math.floor(Math.random() * 5)]), 0, 0.9, 0.06);
    if (kind === 'extinct') this.note(hz(7), 0, 1.4, 0.07, 'triangle');
    if (kind === 'innovation') [24, 31, 34, 38].forEach((s, i) => this.note(hz(s), i * 0.14, 1.6, 0.09));
    if (kind === 'mass') [0, -5, -12].forEach((s, i) => this.note(hz(s), i * 0.35, 2.4, 0.16, 'triangle'));
    if (kind === 'action') this.note(hz(12), 0, 0.6, 0.12);
    if (kind === 'goal') [24, 28, 31, 36].forEach((s, i) => this.note(hz(s), i * 0.11, 2, 0.1));
  }
}
