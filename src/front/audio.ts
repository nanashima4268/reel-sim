/** Cabinet sounds: CC0 samples (Kenney, public/sounds) with synthesized fallbacks and synthesized lamp/motor sounds. */
export class Sound {
  private ctx: AudioContext | null = null;
  private hum: { osc: OscillatorNode; gain: GainNode } | null = null;
  muted = false;

  private buffers = new Map<string, AudioBuffer>();

  /** must be called from a user gesture */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      void this.load();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** CC0 samples (Kenney); synthesized fallbacks are used until they load or if they fail */
  private async load() {
    const ctx = this.ctx!;
    await Promise.all(
      ['stop1', 'stop2', 'stop3', 'lever', 'bet', 'pay', 'button'].map(async (name) => {
        try {
          const res = await fetch(`./sounds/${name}.mp3`);
          this.buffers.set(name, await ctx.decodeAudioData(await res.arrayBuffer()));
        } catch {
          /* keep the synthesized fallback */
        }
      }),
    );
  }

  private sample(name: string, gain = 1, when = 0, rate = 1): boolean {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf) return false;
    if (this.muted) return true;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(ctx.destination);
    src.start(ctx.currentTime + when);
    return true;
  }

  private noise(dur: number, freq: number, q: number, gain: number, when = 0) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + when;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length / 5));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = 'sine', when = 0, slideTo?: number) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  lever() {
    if (this.sample('lever', 0.9)) return;
    this.noise(0.06, 1800, 1.2, 0.6);
    this.tone(90, 0.08, 0.25, 'square');
  }

  bet() {
    if (this.sample('bet', 0.8)) return;
    this.noise(0.03, 3000, 2, 0.35);
  }

  stop(reel = 0) {
    if (this.sample(`stop${reel + 1}`, 0.9)) return;
    this.tone(140, 0.09, 0.5, 'sine', 0, 70);
    this.noise(0.04, 2500, 1.5, 0.4);
  }

  spinStart() {
    const ctx = this.ctx;
    if (!ctx || this.muted || this.hum) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 112; // ~ step rate / 6
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 400;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.3);
    osc.connect(f).connect(gain).connect(ctx.destination);
    osc.start();
    this.hum = { osc, gain };
  }

  spinEnd() {
    if (!this.hum || !this.ctx) return;
    const { osc, gain } = this.hum;
    gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.05);
    osc.stop(this.ctx.currentTime + 0.08);
    this.hum = null;
  }

  pay(count: number) {
    if (this.buffers.has('pay')) {
      for (let i = 0; i < count; i++) this.sample('pay', 0.5, i * 0.07, 0.95 + (i % 3) * 0.05);
      return;
    }
    for (let i = 0; i < count; i++) this.tone(1320, 0.04, 0.12, 'square', i * 0.045);
  }

  lamp() {
    [1568, 2093, 2637].forEach((f, i) => this.tone(f, 0.6, 0.18, 'triangle', i * 0.05));
  }

  replay() {
    this.tone(880, 0.12, 0.15, 'triangle');
    this.tone(1175, 0.12, 0.15, 'triangle', 0.1);
  }

  // --- AT machine cues (synthesized, original)
  /** 前兆: a low rumble */
  rumble() {
    this.noise(0.9, 90, 0.7, 0.9);
    this.tone(55, 0.8, 0.18, 'sawtooth', 0, 40);
  }

  /** lever effects (LEVER_FX): the pickaxe clang rises in pitch with its tier */
  effect(fx: string) {
    if (fx === 'lantern') [660, 990].forEach((f, i) => this.tone(f, 0.35, 0.06, 'sine', i * 0.12));
    else if (fx === 'rock') {
      this.noise(0.5, 300, 0.7, 0.8);
      this.noise(0.25, 900, 1.2, 0.4, 0.15);
    } else if (fx === 'quake') {
      this.noise(1.0, 70, 0.6, 1.0);
      this.tone(48, 0.9, 0.22, 'sawtooth', 0, 36);
    } else if (fx.startsWith('pick')) {
      const tier = Number(fx.slice(4));
      const base = [880, 988, 1175, 1319, 1568, 1760][tier] ?? 880;
      this.noise(0.12, 3000, 1.5, 0.6, 0.2);
      [1, 1.5, 2].forEach((m, i) => this.tone(base * m, 0.5 + tier * 0.1, 0.1, i ? 'triangle' : 'square', 0.2 + i * 0.01));
      if (tier >= 5) [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.3, 0.1, 'triangle', 0.5 + i * 0.07));
    }
  }

  czStart() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 0.16, 'square', i * 0.09));
  }

  atStart() {
    const seq = [523, 659, 784, 1047, 784, 1047, 1319, 1568];
    seq.forEach((f, i) => this.tone(f, 0.24, 0.16, 'square', i * 0.11));
    [1047, 1319, 1568].forEach((f) => this.tone(f, 1.2, 0.1, 'triangle', seq.length * 0.11));
  }

  add() {
    [1568, 2093, 2637, 3136].forEach((f, i) => this.tone(f, 0.3, 0.13, 'triangle', i * 0.05));
  }

  fail() {
    [392, 330, 262].forEach((f, i) => this.tone(f, 0.3, 0.14, 'triangle', i * 0.16));
  }

  atEnd() {
    [784, 659, 523, 659, 784].forEach((f, i) => this.tone(f, 0.28, 0.13, 'triangle', i * 0.14));
  }
}
