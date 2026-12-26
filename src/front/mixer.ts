/**
 * The mixer behind every machine's sounds: settings, buses, files, computed sounds and music.
 * Plan and rules: docs/specs/sound.md. What plays when: audio.ts (slot machines), pachi/sound.ts (pachinko).
 *
 *   cue ─ bus (op / mech / pay / notice / music×duck) ─ player level ─ hall cap ─ limiter ─ out
 */
import type { Voice } from './medal-sound.ts';
import type { Bus, CueDef, Take } from './sound-bank.ts';

// ---------------------------------------------------------------- settings (shared with the settings UI)
export const SOUND_KEY = 'rs.sound';
export const SOUND_LAB_KEY = 'rs.soundlab';
export interface SoundSettings {
  v: 1;
  muted: boolean;
  /** overall volume step 0..10 (3 dB a step, 10 = 0 dB, 0 = silent) */
  level: number;
  /** music volume step 0..10, relative to the overall volume */
  music: number;
}
export const DEFAULT_SOUND: SoundSettings = { v: 1, muted: false, level: 6, music: 7 };
const step = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(10, Math.max(0, Math.round(v))) : d);
export function parseSoundSettings(json: string | null): SoundSettings {
  let o: Partial<SoundSettings> = {};
  try {
    o = JSON.parse(json ?? '{}') ?? {};
  } catch {
    /* defaults */
  }
  return { v: 1, muted: typeof o.muted === 'boolean' ? o.muted : DEFAULT_SOUND.muted, level: step(o.level, DEFAULT_SOUND.level), music: step(o.music, DEFAULT_SOUND.music) };
}
/** gain of a volume step */
export const stepGain = (s: number) => (s <= 0 ? 0 : 10 ** (((s - 10) * 3) / 20));
export const db = (d: number) => 10 ** (d / 20);

/** bus levels (dB, 仮値) and the hall cap */
const BUS_DB: Record<Bus, number> = { op: 0, mech: -4, pay: -2, notice: 0, music: -8 };
const HALL_CAP_DB = -3;
export interface Store {
  get(k: string): string | null;
  set(k: string, v: string): void;
}

/** what a kind of machine brings: its cues and which file each plays */
export interface SoundBook<C extends string, S extends string> {
  bank: Record<C, CueDef>;
  /** published picks; a scene whose music has none stays silent */
  selected: Partial<Record<C, number>>;
  scenes: Record<S, C>;
  /** level of the computed sounds, dB */
  computedDb: number;
  effects(): string[];
  file?(name: string): string;
}

export abstract class Mixer<C extends string = string, S extends string = string> {
  protected readonly book: SoundBook<C, S>;
  protected ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  protected bus = {} as Record<Bus, GainNode>;
  protected duckGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private playing = new Map<C, { src: AudioBufferSourceNode; gain: GainNode }[]>();
  private noiseBuf: AudioBuffer | null = null;
  private s: SoundSettings;
  private store?: Store;
  /** silence of the operation sounds until this ctx time (a presentation tool, unused by default) */
  private quietUntil = 0;
  /** lab picks: candidate index per cue (sound-lab.html) */
  picks: Partial<Record<C, number>> = {};
  /** the lab saves its picks here; the game reads them at start */
  savePicks() {
    this.store?.set(SOUND_LAB_KEY, JSON.stringify(this.picks));
  }
  /** timing log (dev: ?soundlog=1). Called for every cue and input mark; `at` is performance.now() of when it sounds */
  trace: ((cue: string, at: number) => void) | null = null;
  /** told when the settings change (also from the cabinet buttons) */
  onChange: ((s: SoundSettings) => void) | null = null;

  constructor(book: SoundBook<C, S>, store?: Store) {
    this.book = book;
    this.store = store;
    this.s = parseSoundSettings(store?.get(SOUND_KEY) ?? null);
    if (!import.meta.env?.DEV) return;
    try {
      this.picks = JSON.parse(store?.get(SOUND_LAB_KEY) ?? '{}') ?? {};
    } catch {
      this.picks = {};
    }
  }

  // ------------------------------------------------------------ settings
  get settings(): SoundSettings {
    return { ...this.s };
  }
  /** change, apply at once, save to `rs.sound` */
  apply(patch: Partial<Omit<SoundSettings, 'v'>>): SoundSettings {
    this.s = parseSoundSettings(JSON.stringify({ ...this.s, ...patch }));
    this.store?.set(SOUND_KEY, JSON.stringify(this.s));
    this.applyGains();
    this.onChange?.(this.settings);
    return this.settings;
  }
  /** compatibility with the old checkbox */
  get muted() {
    return this.s.muted;
  }
  set muted(m: boolean) {
    this.apply({ muted: m });
  }
  private applyGains() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    this.master.gain.setTargetAtTime(this.s.muted ? 0 : stepGain(this.s.level) * db(HALL_CAP_DB), now, 0.015);
    this.bus.music.gain.setTargetAtTime(stepGain(this.s.music) * db(BUS_DB.music), now, 0.015);
  }

  // ------------------------------------------------------------ setup
  /** must be called from a user gesture */
  unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      limiter.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(limiter);
      this.duckGain = ctx.createGain();
      this.duckGain.connect(this.master);
      for (const b of ['op', 'mech', 'pay', 'notice', 'music'] as Bus[]) {
        const g = ctx.createGain();
        g.gain.value = db(BUS_DB[b]);
        g.connect(b === 'music' ? this.duckGain : this.master);
        this.bus[b] = g;
      }
      // fixed noise for the synthesized fallbacks (no Math.random: same texture every time)
      const n = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = n.getChannelData(0);
      let x = 0x2545f491;
      for (let i = 0; i < d.length; i++) {
        x ^= x << 13;
        x ^= x >>> 17;
        x ^= x << 5;
        d[i] = ((x >>> 0) / 4294967296) * 2 - 1;
      }
      this.noiseBuf = n;
      this.applyGains();
      void this.load();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void ctx.suspend();
        else void ctx.resume();
      });
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private fetchBuffer(name: string): Promise<AudioBuffer | null> {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    const have = this.buffers.get(name);
    if (have) return Promise.resolve(have);
    let p = this.loading.get(name);
    if (!p) {
      p = fetch(`./sounds/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => ctx.decodeAudioData(b))
        .then((buf) => (this.buffers.set(name, buf), buf))
        .catch(() => null);
      this.loading.set(name, p);
    }
    return p;
  }

  private async load() {
    // this machine's effects only; music loads on demand
    await Promise.all(this.book.effects().map((name) => this.fetchBuffer(name)));
    this.startScene();
    await this.compute();
  }

  // ------------------------------------------------------------ computed sounds (medal-sound.ts, pachi/ball-sound.ts)
  private made = new Map<string, AudioBuffer>();
  /** what they go through: the hollow they are heard in, from five places left to right */
  private places: StereoPannerNode[] = [];
  private rings = new Map<number, { src: AudioBufferSourceNode; gain: GainNode }>();

  /** first reflections of that hollow, left and right */
  protected abstract impulse(rate: number): [Float32Array, Float32Array];
  /** name and samples of each sound; null where a long one is still being made */
  protected abstract computed(rate: number): Generator<[string, Float32Array] | null>;

  /** compute the sounds between frames; what is struck before its sound is ready is silent */
  private async compute() {
    const ctx = this.ctx!;
    const room = ctx.createConvolver();
    room.normalize = false;
    const ir = this.impulse(ctx.sampleRate);
    const buf = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
    ir.forEach((d, i) => buf.copyToChannel(d as Float32Array<ArrayBuffer>, i));
    room.buffer = buf;
    const level = ctx.createGain();
    level.gain.value = db(this.book.computedDb);
    room.connect(level).connect(this.bus.pay);
    this.places = [-0.4, -0.2, 0, 0.2, 0.4].map((x) => {
      const p = ctx.createStereoPanner();
      p.pan.value = x;
      p.connect(room);
      return p;
    });
    let start = performance.now();
    for (const made of this.computed(ctx.sampleRate)) {
      if (made) {
        const b = ctx.createBuffer(1, made[1].length, ctx.sampleRate);
        b.copyToChannel(made[1] as Float32Array<ArrayBuffer>, 0);
        this.made.set(made[0], b);
      }
      if (performance.now() - start < 4) continue;
      await new Promise((r) => setTimeout(r));
      start = performance.now();
    }
  }

  /** play computed sounds, `after` s from now */
  protected voices(list: Voice[], after = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.places.length) return;
    const now = ctx.currentTime + after;
    for (const v of list) {
      const buf = this.made.get(v.sound);
      if (!buf) continue;
      const t = now + v.when;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = v.rate ?? 1;
      const gain = ctx.createGain();
      gain.gain.value = v.gain;
      src.connect(gain).connect(this.places[Math.round(((v.pan ?? 0) + 0.4) * 5)]);
      if (v.loop !== undefined) {
        src.loop = true;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(v.gain, t + 0.03);
        gain.gain.setValueAtTime(v.gain, t + Math.max(0.03, v.loop - 0.05));
        gain.gain.linearRampToValueAtTime(0, t + Math.max(0.04, v.loop));
        src.start(t, (v.from ?? 0) * buf.duration);
        src.stop(t + v.loop + 0.05);
      } else src.start(t);
      const voice = { src, gain };
      if (v.ring !== undefined) {
        this.damp(v.ring, t);
        this.rings.set(v.ring, voice);
      }
      src.onended = () => {
        gain.disconnect();
        if (v.ring !== undefined && this.rings.get(v.ring) === voice) this.rings.delete(v.ring);
      };
    }
  }

  /** what is touched stops ringing */
  protected damp(id: number, at = this.ctx?.currentTime ?? 0) {
    const old = this.rings.get(id);
    if (!old) return;
    this.rings.delete(id);
    old.gain.gain.setTargetAtTime(0, at, 0.012);
    old.src.stop(at + 0.08);
  }

  // ------------------------------------------------------------ music
  private scene_: S | null = null;
  private music: { cue: C; file: string; src: AudioBufferSourceNode; gain: GainNode; at: number } | null = null;
  /** the music follows a visible state; null = no music. Safe to call before unlock (starts later). */
  scene(s: S | null) {
    if (s === this.scene_) return;
    this.scene_ = s;
    this.log(`scene:${s ?? 'none'}`);
    this.startScene();
  }
  /** audition a music cue's candidate (lab) */
  playMusic(cue: C, take?: number) {
    this.scene_ = null;
    void this.switchMusic(cue, take);
  }
  private startScene() {
    const cue = this.scene_ ? this.book.scenes[this.scene_] : null;
    const selected = cue && (this.picks[cue] ?? this.book.selected[cue]) !== undefined;
    void this.switchMusic(selected ? cue : null);
  }
  private musicReq = 0;
  private async switchMusic(cue: C | null, take?: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const req = ++this.musicReq;
    const file = cue ? this.take(cue, undefined, take)[0] : null;
    if (this.music && cue && this.music.cue === cue && this.music.file === file?.file) return;
    // fade out what plays (0.5 s)
    if (this.music) {
      const old = this.music;
      this.music = null;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      old.src.stop(ctx.currentTime + 0.8);
    }
    if (!cue || !file) return;
    const buf = await this.fetchBuffer(file.file);
    // the scene may have changed while loading
    if (!buf || req !== this.musicReq) return;
    // a new track waits for a fanfare / notice that is still sounding (fanfare first, then the music)
    this.startMusic(ctx, cue, file, buf, Math.max(ctx.currentTime, take === undefined ? this.duckEnd : 0));
  }
  private startMusic(ctx: AudioContext, cue: C, file: Take, buf: AudioBuffer, t: number) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(db(file.db ?? 0), t + (file.rise ?? 0.5));
    src.connect(gain).connect(this.bus.music);
    src.start(t);
    this.log(cue, t - ctx.currentTime);
    this.music = { cue, file: file.file, src, gain, at: t };
  }
  /** a track still waiting for its turn waits for a later sound too, so it begins at its beginning */
  private postponeMusic() {
    const m = this.music;
    if (!this.ctx || !m || m.at <= this.ctx.currentTime || m.at >= this.duckEnd) return;
    const buf = this.buffers.get(m.file);
    const file = (this.book.bank[m.cue].takes as Take[][]).flat().find((tk) => tk.file === m.file);
    if (!buf || !file) return;
    m.src.stop();
    m.gain.disconnect();
    this.startMusic(this.ctx, m.cue, file, buf, this.duckEnd);
  }

  // ------------------------------------------------------------ playing
  protected log(cue: string, when = 0) {
    this.trace?.(cue, performance.now() + when * 1000);
  }
  /** record an input or reel event in the timing log (no sound) */
  mark(name: string, at = performance.now()) {
    this.trace?.('in:' + name, at);
  }

  private take(id: C, variant?: number, force?: number): Take[] {
    const takes = this.book.bank[id].takes as Take[][];
    if (force !== undefined && takes[force]) return takes[force];
    const pick = this.picks[id] ?? this.book.selected[id];
    if (pick !== undefined && takes[pick]) return takes[pick];
    return takes[variant !== undefined ? variant % takes.length : 0];
  }

  /**
   * Play a cue. Returns false if its sample is not loaded (the caller then synthesizes).
   * when: seconds from now; rate multiplies the take's rate; variant picks a take when the lab has none;
   * length ends the sound after that many seconds.
   */
  play(id: C, o: { when?: number; rate?: number; db?: number; variant?: number; take?: number; bus?: Bus; log?: string; length?: number } = {}): boolean {
    const ctx = this.ctx;
    const def: CueDef = this.book.bank[id];
    if (o.log !== '') this.log(o.log ?? id, o.when ?? 0);
    if (!ctx) return true;
    const layers = this.take(id, o.variant, o.take).map((tk) => ({ ...tk, file: this.book.file?.(tk.file) ?? tk.file }));
    if (!layers.every((tk) => this.buffers.has(tk.file))) return false;
    const t = ctx.currentTime + (o.when ?? 0);
    if (def.bus === 'op' && t < this.quietUntil) return true;
    const list = this.playing.get(id) ?? [];
    const max = def.voices ?? 4;
    let longest = 0;
    for (const tk of layers) {
      const buf = this.buffers.get(tk.file)!;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = (tk.rate ?? 1) * (o.rate ?? 1);
      const gain = ctx.createGain();
      gain.gain.value = db((tk.db ?? 0) + (o.db ?? 0));
      src.connect(gain).connect(this.bus[o.bus ?? def.bus]);
      src.start(t);
      const voice = { src, gain };
      list.push(voice);
      src.onended = () => {
        const i = list.indexOf(voice);
        if (i >= 0) list.splice(i, 1);
      };
      if (o.length !== undefined) this.fade(voice, t + o.length);
      longest = Math.max(longest, buf.duration / src.playbackRate.value);
    }
    while (list.length > max * layers.length) this.fade(list.shift()!, t);
    this.playing.set(id, list);
    if (def.duck) this.duck(t, longest);
    return true;
  }
  /** end a voice at ctx time t without a click (about 10 ms) */
  private fade(v: { src: AudioBufferSourceNode; gain: GainNode }, t: number) {
    v.gain.gain.setTargetAtTime(0, t, 0.003);
    try {
      v.src.stop(t + 0.02);
    } catch {
      /* already stopped */
    }
  }
  /** stop what a cue still plays or has scheduled */
  protected cut(...ids: C[]) {
    if (!this.ctx) return;
    for (const id of ids) for (const v of this.playing.get(id)?.splice(0) ?? []) this.fade(v, this.ctx.currentTime);
  }

  /** lower the music while a notice plays (−6 dB, back over 0.4 s; 設計) */
  private duckEnd = 0;
  /** a result that sounds before this ctx time keeps the music silent instead of only lowering it */
  private hushEnd = -1;
  private duck(t: number, dur: number) {
    const g = this.duckGain?.gain;
    if (!g) return;
    const end = Math.max(this.duckEnd, t + dur);
    this.duckEnd = end;
    this.postponeMusic();
    g.cancelScheduledValues(t);
    g.setTargetAtTime(t < this.hushEnd ? 0 : 0.5, t, 0.02);
    g.setTargetAtTime(1, end, 0.13);
  }

  /** the music stops for `ms`, and stays out until the sound that follows ends; without one it comes back by itself */
  protected hush(ms: number) {
    const g = this.duckGain?.gain;
    if (!this.ctx || !g) return;
    const t = this.ctx.currentTime;
    // the result cue is sent on a later animation frame, so wait a little past the end of the pause
    this.hushEnd = t + ms / 1000 + 0.25;
    this.duckEnd = Math.max(this.duckEnd, this.hushEnd);
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0, t, 0.01);
    g.setTargetAtTime(1, this.duckEnd, 0.13);
  }

  /** silence the operation sounds for a while (a presentation tool) */
  silence(ms: number) {
    if (this.ctx) this.quietUntil = this.ctx.currentTime + ms / 1000;
  }

  // ------------------------------------------------------------ synthesized fallbacks
  protected noise(dur: number, freq: number, q: number, gain: number, bus: Bus, when = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.bus[bus]);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  protected tone(freq: number, dur: number, gain: number, bus: Bus, type: OscillatorType = 'sine', when = 0, slideTo?: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus[bus]);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  protected notes(freqs: number[], gap: number, dur: number, gain: number, type: OscillatorType = 'triangle') {
    freqs.forEach((f, i) => this.tone(f, dur, gain, 'notice', type, i * gap));
  }
}
