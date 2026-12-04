// Sound for Farlight: a tiny WebAudio synth, no audio files. Everything is
// an oscillator or filtered noise so the game stays static files only.

export function makeAudio() {
  const audio = {
    ctx: null,
    muted: false,
    /** Create the context on first use (browsers need a user gesture). */
    ensure() {
      if (!this.ctx) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          this.ctx = new AC();
        } catch {
          this.ctx = null;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    /** One short tone. */
    tone(freq, dur, type = 'sine', gain = 0.08, slideTo = null) {
      if (this.muted) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      amp.gain.setValueAtTime(gain, t0);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(amp).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    },
    /** A soft burst of noise, for thrusters and bumps. */
    noise(dur, gain = 0.05, cutoff = 900) {
      if (this.muted) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(gain, t0);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter).connect(amp).connect(ctx.destination);
      src.start(t0);
    },
    /** Survey complete: a rising two-note chime. */
    chime() {
      this.tone(523, 0.16, 'sine', 0.07);
      setTimeout(() => this.tone(784, 0.28, 'sine', 0.07), 120);
    },
    /** Scanner pulse: a sonar ping that falls away. */
    ping() {
      this.tone(880, 0.7, 'sine', 0.06, 220);
    },
    /** Docking clunk. */
    clunk() {
      this.noise(0.12, 0.09, 500);
      this.tone(140, 0.14, 'triangle', 0.08, 90);
    },
    /** Hull bump: a dull thud. */
    thud() {
      this.noise(0.18, 0.12, 300);
    },
    /** A found cache: a bright blip. */
    blip() {
      this.tone(660, 0.1, 'square', 0.04);
      setTimeout(() => this.tone(990, 0.14, 'square', 0.04), 90);
    },
    /** Thruster loop tick, called while burning (throttled by the caller). */
    thrust() {
      this.noise(0.09, 0.02, 1200);
    },
  };
  return audio;
}
