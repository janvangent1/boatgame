/**
 * Synthesized boat engine sounds — each boat type has a distinct voice.
 *
 * speedboat : gasoline outboard — raspy sawtooth, mid-forward resonance,
 *             exhaust harmonic chatter, fast RPM response
 * jetski    : PWC — buzzy square wave + jet-pump whine oscillator that
 *             rises quadratically with throttle, very reactive
 * catamaran : diesel inboard — deep sawtooth with resonant bass filter,
 *             strong sub-fundamental knock, slow diesel-lag response
 */
export type BoatEngineType = 'speedboat' | 'jetski' | 'catamaran' | 'cruiseship' | 'containership' | 'fishingboat' | 'canoe' | 'duckboat';

interface WhineSpec { idleHz: number; maxHz: number; gain: number; }

interface EngineProfile {
  idleHz: number; maxHz: number;
  oscType: OscillatorType;
  subRatio: number; subGain: number;
  harmRatio: number; harmGain: number;
  filtHz: number; filtQ: number;
  noiseType: BiquadFilterType; noiseFiltHz: number; noiseFiltQ: number;
  noiseMaxGain: number;
  engBase: number; engRange: number;
  rpmTau: number;
  whine: WhineSpec | null;
}

const PROFILES: Record<BoatEngineType, EngineProfile> = {
  speedboat: {
    idleHz: 78,  maxHz: 240,  oscType: 'sawtooth',
    subRatio: 0.5, subGain: 0.40,
    harmRatio: 2.5, harmGain: 0.14,
    filtHz: 1300, filtQ: 2.0,
    noiseType: 'bandpass', noiseFiltHz: 800, noiseFiltQ: 1.5,
    noiseMaxGain: 0.048,
    engBase: 0.040, engRange: 0.16,
    rpmTau: 0.28,
    whine: null,
  },
  jetski: {
    idleHz: 100, maxHz: 360,  oscType: 'square',
    subRatio: 0.5, subGain: 0.18,
    harmRatio: 0,  harmGain: 0,
    filtHz: 2400, filtQ: 1.2,
    noiseType: 'highpass', noiseFiltHz: 1600, noiseFiltQ: 0.8,
    noiseMaxGain: 0.060,
    engBase: 0.042, engRange: 0.14,
    rpmTau: 0.14,
    whine: { idleHz: 550, maxHz: 2100, gain: 0.055 },
  },
  catamaran: {
    idleHz: 44,  maxHz: 118,  oscType: 'sawtooth',
    subRatio: 1.0, subGain: 0.65,
    harmRatio: 3.0, harmGain: 0.08,
    filtHz: 550,  filtQ: 3.8,
    noiseType: 'lowpass', noiseFiltHz: 260, noiseFiltQ: 0.7,
    noiseMaxGain: 0.030,
    engBase: 0.056, engRange: 0.11,
    rpmTau: 0.55,
    whine: null,
  },
  // massive diesel thump — lower, slower, louder sub than catamaran
  cruiseship: {
    idleHz: 22,  maxHz: 68,  oscType: 'sawtooth',
    subRatio: 1.0, subGain: 0.90,
    harmRatio: 2.0, harmGain: 0.05,
    filtHz: 320,  filtQ: 6.5,
    noiseType: 'lowpass', noiseFiltHz: 140, noiseFiltQ: 0.5,
    noiseMaxGain: 0.022,
    engBase: 0.072, engRange: 0.08,
    rpmTau: 1.40,
    whine: null,
  },
  // same brute diesel voice as the cruise ship — same mass class, same engine room
  containership: {
    idleHz: 22,  maxHz: 68,  oscType: 'sawtooth',
    subRatio: 1.0, subGain: 0.90,
    harmRatio: 2.0, harmGain: 0.05,
    filtHz: 320,  filtQ: 6.5,
    noiseType: 'lowpass', noiseFiltHz: 140, noiseFiltQ: 0.5,
    noiseMaxGain: 0.022,
    engBase: 0.072, engRange: 0.08,
    rpmTau: 1.40,
    whine: null,
  },
  // same diesel inboard voice as the catamaran — matches its dynamics
  fishingboat: {
    idleHz: 44,  maxHz: 118,  oscType: 'sawtooth',
    subRatio: 1.0, subGain: 0.65,
    harmRatio: 3.0, harmGain: 0.08,
    filtHz: 550,  filtQ: 3.8,
    noiseType: 'lowpass', noiseFiltHz: 260, noiseFiltQ: 0.7,
    noiseMaxGain: 0.030,
    engBase: 0.056, engRange: 0.11,
    rpmTau: 0.55,
    whine: null,
  },
  // no engine — just quiet paddle splashes
  canoe: {
    idleHz: 30,  maxHz: 70,  oscType: 'sine',
    subRatio: 0.5, subGain: 0.15,
    harmRatio: 0,  harmGain: 0,
    filtHz: 600,  filtQ: 1.0,
    noiseType: 'bandpass', noiseFiltHz: 900, noiseFiltQ: 1.0,
    noiseMaxGain: 0.050,
    engBase: 0.020, engRange: 0.05,
    rpmTau: 0.35,
    whine: null,
  },
  // small put-put motor, playful and buzzy
  duckboat: {
    idleHz: 60,  maxHz: 180, oscType: 'square',
    subRatio: 0.5, subGain: 0.25,
    harmRatio: 2.0, harmGain: 0.10,
    filtHz: 1000, filtQ: 1.5,
    noiseType: 'bandpass', noiseFiltHz: 700, noiseFiltQ: 1.2,
    noiseMaxGain: 0.040,
    engBase: 0.045, engRange: 0.12,
    rpmTau: 0.30,
    whine: null,
  },
};

interface Voice {
  engGain:   GainNode;
  mainOsc:   OscillatorNode;
  subOsc:    OscillatorNode;
  harmOsc:   OscillatorNode | null;
  whineOsc:  OscillatorNode | null;
  whineGain: GainNode | null;
  whineFilt: BiquadFilterNode | null;
  noiseGain: GainNode;
  noiseSrc:  AudioBufferSourceNode;
}

export class GameAudio {
  private ctx:      AudioContext | null = null;
  private master:   GainNode | null = null;
  private voice:    Voice | null = null;
  private boatType: BoatEngineType = 'speedboat';
  private rpmSmooth = 0;

  /** Call when the player selects a boat — updates engine sound character */
  setBoatType(type: BoatEngineType) {
    if (this.boatType === type) return;
    this.boatType = type;
    this.rpmSmooth = 0;
    if (this.ctx && this.master) this.rebuildVoice();
  }

  /** Must be called from a user gesture (browser autoplay policy) */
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
    this.rebuildVoice();
  }

  private rebuildVoice() {
    const ctx    = this.ctx!;
    const master = this.master!;
    const p      = PROFILES[this.boatType];
    const t      = ctx.currentTime;

    // fade out + schedule stop of old voice nodes
    if (this.voice) {
      const v = this.voice;
      v.engGain.gain.setTargetAtTime(0, t, 0.05);
      if (v.whineGain) v.whineGain.gain.setTargetAtTime(0, t, 0.05);
      v.noiseGain.gain.setTargetAtTime(0, t, 0.05);
      setTimeout(() => {
        [v.mainOsc, v.subOsc, v.harmOsc, v.whineOsc].forEach(o => { try { o?.stop(); } catch {} });
        try { v.noiseSrc.stop(); } catch {}
      }, 250);
      this.voice = null;
    }

    // ── noise (wind / water / engine breathiness) ──────────────────────────
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < nd.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      nd[i] = last * 3.5;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    const noiseFilt = ctx.createBiquadFilter();
    noiseFilt.type = p.noiseType;
    noiseFilt.frequency.value = p.noiseFiltHz;
    noiseFilt.Q.value = p.noiseFiltQ;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.008;
    noiseSrc.connect(noiseFilt);
    noiseFilt.connect(noiseGain);
    noiseGain.connect(master);
    noiseSrc.start();

    // ── main engine filter (shapes the tonal character) ────────────────────
    const mainFilt = ctx.createBiquadFilter();
    mainFilt.type = 'lowpass';
    mainFilt.frequency.value = p.filtHz;
    mainFilt.Q.value = p.filtQ;
    const engGain = ctx.createGain();
    engGain.gain.value = 0;
    engGain.connect(mainFilt);
    mainFilt.connect(master);

    // ── primary oscillator ─────────────────────────────────────────────────
    const mainOsc = ctx.createOscillator();
    mainOsc.type = p.oscType;
    mainOsc.frequency.value = p.idleHz;
    mainOsc.connect(engGain);
    mainOsc.start();

    // ── sub oscillator ─────────────────────────────────────────────────────
    const subGainNode = ctx.createGain();
    subGainNode.gain.value = p.subGain;
    const subOsc = ctx.createOscillator();
    subOsc.type = 'square';
    subOsc.frequency.value = p.idleHz * p.subRatio;
    subOsc.connect(subGainNode);
    subGainNode.connect(engGain);
    subOsc.start();

    // ── exhaust harmonic (speedboat chatter / catamaran knock) ─────────────
    let harmOsc: OscillatorNode | null = null;
    if (p.harmGain > 0) {
      const harmGainNode = ctx.createGain();
      harmGainNode.gain.value = p.harmGain;
      harmOsc = ctx.createOscillator();
      harmOsc.type = 'sawtooth';
      harmOsc.frequency.value = p.idleHz * p.harmRatio;
      harmOsc.connect(harmGainNode);
      harmGainNode.connect(engGain);
      harmOsc.start();
    }

    // ── jet-pump whine (jetski only) ───────────────────────────────────────
    let whineOsc:  OscillatorNode | null = null;
    let whineGain: GainNode | null = null;
    let whineFilt: BiquadFilterNode | null = null;
    if (p.whine) {
      whineGain = ctx.createGain();
      whineGain.gain.value = 0;
      whineFilt = ctx.createBiquadFilter();
      whineFilt.type = 'bandpass';
      whineFilt.frequency.value = p.whine.idleHz;
      whineFilt.Q.value = 5.0;
      whineOsc = ctx.createOscillator();
      whineOsc.type = 'sawtooth';
      whineOsc.frequency.value = p.whine.idleHz;
      whineOsc.connect(whineFilt);
      whineFilt.connect(whineGain);
      whineGain.connect(master);
      whineOsc.start();
    }

    this.voice = {
      engGain, mainOsc, subOsc, harmOsc,
      whineOsc, whineGain, whineFilt,
      noiseGain, noiseSrc,
    };
  }

  /** rpm 0..1, speedNorm 0..1 — call every frame while playing */
  setEngine(rpm: number, speedNorm: number, dt: number) {
    if (!this.ctx || !this.voice) return;
    const p = PROFILES[this.boatType];
    this.rpmSmooth += (rpm - this.rpmSmooth) * Math.min(dt / p.rpmTau, 1);
    const r = this.rpmSmooth;
    const f = p.idleHz + r * (p.maxHz - p.idleHz);
    const t = this.ctx.currentTime;
    const v = this.voice;

    v.mainOsc.frequency.setTargetAtTime(f, t, 0.04);
    v.subOsc.frequency.setTargetAtTime(f * p.subRatio, t, 0.04);
    if (v.harmOsc) v.harmOsc.frequency.setTargetAtTime(f * p.harmRatio, t, 0.04);

    const active = r > 0.02;
    v.engGain.gain.setTargetAtTime(active ? p.engBase + r * p.engRange : 0, t, 0.07);
    v.noiseGain.gain.setTargetAtTime(0.008 + speedNorm * p.noiseMaxGain, t, 0.18);

    if (v.whineOsc && v.whineGain && v.whineFilt && p.whine) {
      // whine rises quadratically — kicks in hard at high throttle
      const wf = p.whine.idleHz + r * r * (p.whine.maxHz - p.whine.idleHz);
      v.whineOsc.frequency.setTargetAtTime(wf, t, 0.03);
      v.whineFilt.frequency.setTargetAtTime(wf, t, 0.03);
      v.whineGain.gain.setTargetAtTime(r > 0.05 ? p.whine.gain * r * r : 0, t, 0.08);
    }
  }

  stopEngine() {
    if (this.ctx && this.voice) {
      const t = this.ctx.currentTime;
      this.voice.engGain.gain.setTargetAtTime(0, t, 0.12);
      if (this.voice.whineGain) this.voice.whineGain.gain.setTargetAtTime(0, t, 0.12);
      this.voice.noiseGain.gain.setTargetAtTime(0.008, t, 0.2);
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

  click()  { this.blip(700, 0.07, 'square', 0.12); }
  select() { this.blip(520, 0.12, 'triangle', 0.2, 780); }
  back()   { this.blip(420, 0.1,  'triangle', 0.15, 300); }

  collect() {
    this.blip(660, 0.18, 'sine', 0.3, 990);
    setTimeout(() => this.blip(990, 0.22, 'sine', 0.25, 1320), 90);
  }

  checkpoint() { this.blip(550, 0.25, 'triangle', 0.3, 825); }

  horn() {
    this.blip(220, 0.5, 'sawtooth', 0.3);
    this.blip(277, 0.5, 'sawtooth', 0.2);
  }

  quack() {
    this.blip(600, 0.12, 'sawtooth', 0.28, 260);
    setTimeout(() => this.blip(520, 0.10, 'sawtooth', 0.22, 220), 130);
  }

  splash() {
    if (!this.ctx || !this.master) return;
    const t   = this.ctx.currentTime;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.3, this.ctx.sampleRate);
    const d   = buf.getChannelData(0);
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

  capsize()  { this.blip(330, 0.6, 'sawtooth', 0.3, 110); }

  fanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => setTimeout(() => this.blip(n, 0.35, 'triangle', 0.3), i * 130));
  }
}
