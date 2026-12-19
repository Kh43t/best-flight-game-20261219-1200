// Every sound is synthesised: prop engine, wind, chimes, alarm, dawn pad.
export class DawnAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.padTimer = 0;
  }

  wake() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(windFilter).connect(this.windGain).connect(this.master);
    wind.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.8;
  }

  update(plane, flying, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 42 + plane.throttle * 96 : 0;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + plane.throttle * 0.05 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(
      flying && !plane.onGround ? Math.min(0.09, plane.speed * 0.0011) : 0, t, 0.2);
    this.padTimer -= dt;
    if (this.padTimer <= 0) {
      this.padTimer = 7;
      this.padChord();
    }
  }

  tone(freq, when, length, gain, type = "sine") {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(gain, when + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, when + length);
    osc.connect(env).connect(this.master);
    osc.start(when);
    osc.stop(when + length + 0.05);
  }

  padChord() {
    if (!this.ctx || this.muted) return;
    const roots = [196, 220, 174.6, 164.8];
    const root = roots[Math.floor(Math.random() * roots.length)];
    const now = this.ctx.currentTime;
    for (const mult of [1, 1.25, 1.5]) this.tone(root * mult, now, 6.5, 0.016, "triangle");
  }

  chime(good = true) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = good ? [659.3, 880, 1318.5] : [392, 311.1];
    notes.forEach((n, i) => this.tone(n, now + i * 0.11, 0.55, 0.07, "triangle"));
  }

  splash() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(1180, now, 0.5, 0.05, "sine");
    this.tone(740, now + 0.14, 0.7, 0.045, "sine");
  }

  thud(hard) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(hard ? 58 : 84, now, 0.5, hard ? 0.22 : 0.1, "sine");
  }

  alarm() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tone(1046, now, 0.16, 0.05, "square");
    this.tone(1046, now + 0.22, 0.16, 0.05, "square");
  }
}
