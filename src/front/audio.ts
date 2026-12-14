/** Synthesized cabinet sounds (placeholders until CC0 samples are chosen). */
export class Sound {
  private ctx: AudioContext | null = null;
  private hum: { osc: OscillatorNode; gain: GainNode } | null = null;
  muted = false;

  /** must be called from a user gesture */
  unlock() {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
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
    this.noise(0.06, 1800, 1.2, 0.6);
    this.tone(90, 0.08, 0.25, 'square');
  }

  bet() {
    this.noise(0.03, 3000, 2, 0.35);
  }

  stop() {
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
    for (let i = 0; i < count; i++) this.tone(1320, 0.04, 0.12, 'square', i * 0.045);
  }

  lamp() {
    [1568, 2093, 2637].forEach((f, i) => this.tone(f, 0.6, 0.18, 'triangle', i * 0.05));
  }

  replay() {
    this.tone(880, 0.12, 0.15, 'triangle');
    this.tone(1175, 0.12, 0.15, 'triangle', 0.1);
  }
}
