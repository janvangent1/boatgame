/**
 * All sound is synthesized with the Web Audio API — no audio files needed.
 * Engine = saw + sub-osc + filtered noise, pitch follows RPM.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private noiseGain: GainNode | null = null;
  private master: GainNode | null = null;
  private rpmSmooth = 0;

  /** must be called from a user gesture (browser autoplay policy) */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // engine voice
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 900;
    this.engineGain.connect(filt);
    filt.connect(this.master);

    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 70;
    this.engineSub = ctx.createOscillator();
    this.engineSub.type = 'square';
    this.engineSub.frequency.value = 35;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    this.engineOsc.connect(this.engineGain);
    this.engineSub.connect(subGain);
    subGain.connect(this.engineGain);
    this.engineOsc.start();
    this.engineSub.start();

    // water/wind noise
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish
      data[i] = last * 3.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.015;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 500;
    noise.connect(nf);
    nf.connect(this.noiseGain);
    this.noiseGain.connect(this.master);
    noise.start();
  }

  /** rpm 0..1, speed 0..1 — call every frame while playing */
  setEngine(rpm: number, speedNorm: number, dt: number) {
    if (!this.ctx || !this.engineOsc || !this.engineSub || !this.engineGain || !this.noiseGain) return;
    this.rpmSmooth += (rpm - this.rpmSmooth) * Math.min(dt * 4, 1);
    const r = this.rpmSmooth;
    const f = 55 + r * 160;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(f / 2, t, 0.05);
    this.engineGain.gain.setTargetAtTime(r > 0.02 ? 0.05 + r * 0.13 : 0, t, 0.08);
    this.noiseGain.gain.setTargetAtTime(0.01 + speedNorm * 0.05, t, 0.2);
  }

  stopEngine() {
    if (this.ctx && this.engineGain && this.noiseGain) {
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, t, 0.1);
      this.noiseGain.gain.setTargetAtTime(0.01, t, 0.2);
    }
    this.rpmSmooth = 0;
  }

  private blip(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.25, glideTo?: number) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  click() { this.blip(700, 0.07, 'square', 0.12); }
  select() { this.blip(520, 0.12, 'triangle', 0.2, 780); }
  back() { this.blip(420, 0.1, 'triangle', 0.15, 300); }

  /** ring / objective collected — happy rising blip */
  collect() {
    this.blip(660, 0.18, 'sine', 0.3, 990);
    setTimeout(() => this.blip(990, 0.22, 'sine', 0.25, 1320), 90);
  }

  checkpoint() { this.blip(550, 0.25, 'triangle', 0.3, 825); }

  horn() {
    this.blip(220, 0.5, 'sawtooth', 0.3);
    this.blip(277, 0.5, 'sawtooth', 0.2);
  }

  splash() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.3, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1200;
    const g = this.ctx.createGain();
    g.gain.value = 0.18;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  }

  capsize() { this.blip(330, 0.6, 'sawtooth', 0.3, 110); }

  fanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => setTimeout(() => this.blip(n, 0.35, 'triangle', 0.3), i * 130));
  }
}
