/**
 * Cabinet sound: samples (public/sounds, picked in sound-bank.ts) through a small mixer, with synthesized fallbacks.
 * Plan and rules: docs/specs/sound.md. Sound never reads or draws from the game's random streams; variation is
 * deterministic (per reel, round robin) so the same play gives the same sounds.
 *
 *   cue ─ bus (op / mech / pay / notice / music×duck) ─ player level ─ hall cap ─ limiter ─ out
 */
import { audible, HOPPER_START_MS, inserting, lending, medalBank, payout, recess, scooping, strike, type Hit, type Voice } from './medal-sound.ts';
import { BANK, SELECTED, SCENE_CUE, effectsOf, fileOf, type Bus, type CueDef, type CueId, type MachineNo, type Scene, type Take } from './sound-bank.ts';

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
const db = (d: number) => 10 ** (d / 20);

/** bus levels (dB, 仮値) and the hall cap */
const BUS_DB: Record<Bus, number> = { op: 0, mech: -4, pay: -2, notice: 0, music: -8 };
const HALL_CAP_DB = -3;
/** ms per medal paid, as in each machine's o#-pay file (STEP in tools/synth/ops.py) */
export const PAY_MS: Record<MachineNo, number> = { 1: 95, 2: 100, 3: 105 };
/** ms between medals dropped into the slot by hand (仮値) */
export const INSERT_MS = 70;
/** ms from a win to the hopper's first medal in the tray: the credit fills up first, and its motor needs its time */
export const hopperDelay = (pay: number, overflow: number, ms: number) => Math.max(HOPPER_START_MS, (pay - overflow) * ms);
/** the lending unit lets a medal go this often: 600 a minute, as hoppers of its kind are rated (docs/research/hall.md) */
export const LEND_MS = 100;
/** its motor runs this long before the first one (仮値) */
export const LEND_START_MS = 250;
/** the medals against the electronic sounds (仮値: at a home machine the medals were the louder ones) */
const MEDAL_DB = 5;
/** the physics tells of all the strikes of a frame at once: this much later they are heard in their true rhythm */
const STRIKE_LAG_MS = 18;
/** ms between the three ticks of the bet sound (one per medal) */
export const BET_MS: Record<MachineNo, number> = { 1: 90, 2: 105, 3: 120 };
/** medals in one o#-pay file; no single win pays more */
const PAY_MAX = 15;
/** reel motors: pitch of the hum (real machines: 222 or 333 Hz) */
const HUM_HZ: Record<MachineNo, number> = { 1: 333, 2: 222, 3: 333 };
const HUM = db(-38);
/** how long a button stays down before its return click (仮値) */
const HELD_S = 0.12;

/** a lever-time show from the presentation (structural, so this file does not depend on its types) */
export interface LeverShowLike {
  fx: string;
  ore?: string;
  flash?: boolean;
  notice?: number;
  judgeTier?: number;
}

interface Store {
  get(k: string): string | null;
  set(k: string, v: string): void;
}

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus = {} as Record<Bus, GainNode>;
  private duckGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private voices = new Map<CueId, { src: AudioBufferSourceNode; gain: GainNode }[]>();
  private motor: { osc: OscillatorNode; gain: GainNode; brakes: number[] } | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private s: SoundSettings;
  private store?: Store;
  /** silence of the operation sounds until this ctx time (a presentation tool, unused by default) */
  private quietUntil = 0;
  /** lab picks: candidate index per cue (sound-lab.html) */
  picks: Partial<Record<CueId, number>> = {};
  /** the lab saves its picks here; the game reads them at start */
  savePicks() {
    this.store?.set(SOUND_LAB_KEY, JSON.stringify(this.picks));
  }
  /** whose sound set plays. Set before unlock(). */
  machine: MachineNo = 1;
  /** timing log (dev: ?soundlog=1). Called for every cue and input mark; `at` is performance.now() of when it sounds */
  trace: ((cue: string, at: number) => void) | null = null;
  /** told when the settings change (also from the cabinet buttons) */
  onChange: ((s: SoundSettings) => void) | null = null;

  constructor(store?: Store) {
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
  /** a confirmation sound after a volume change (only once unlocked) */
  preview(kind: 'level' | 'music' = 'level') {
    if (kind === 'music') this.play('bonus.end', { bus: 'music' });
    else this.play('confirm');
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
    await Promise.all(effectsOf(this.machine).map((name) => this.fetchBuffer(name)));
    this.startScene();
    if (this.machine !== 2) await this.loadMedals();
  }

  // ------------------------------------------------------------ medals (medal-sound.ts: computed, not recorded)
  private medalSounds = new Map<string, AudioBuffer>();
  /** what the medals go through: the recess of the tray, from five places left to right */
  private places: StereoPannerNode[] = [];
  private rings = new Map<number, { src: AudioBufferSourceNode; gain: GainNode }>();
  private audible = audible();

  /** compute the sounds between frames; the first medal may fall before all are ready, and is then silent */
  private async loadMedals() {
    const ctx = this.ctx!;
    const room = ctx.createConvolver();
    room.normalize = false;
    const ir = recess(ctx.sampleRate);
    const buf = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
    ir.forEach((d, i) => buf.copyToChannel(d as Float32Array<ArrayBuffer>, i));
    room.buffer = buf;
    const level = ctx.createGain();
    level.gain.value = db(MEDAL_DB);
    room.connect(level).connect(this.bus.pay);
    this.places = [-0.4, -0.2, 0, 0.2, 0.4].map((x) => {
      const p = ctx.createStereoPanner();
      p.pan.value = x;
      p.connect(room);
      return p;
    });
    let start = performance.now();
    for (const made of medalBank(ctx.sampleRate)) {
      if (made) {
        const b = ctx.createBuffer(1, made[1].length, ctx.sampleRate);
        b.copyToChannel(made[1] as Float32Array<ArrayBuffer>, 0);
        this.medalSounds.set(made[0], b);
      }
      if (performance.now() - start < 4) continue;
      await new Promise((r) => setTimeout(r));
      start = performance.now();
    }
  }

  /** play a strike or a run of the hopper, `after` s from now */
  private medals(list: Voice[], after = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.places.length) return;
    const now = ctx.currentTime + after;
    for (const v of list) {
      const buf = this.medalSounds.get(v.sound);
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
        this.touch(v.ring, t);
        this.rings.set(v.ring, voice);
      }
      src.onended = () => {
        gain.disconnect();
        if (v.ring !== undefined && this.rings.get(v.ring) === voice) this.rings.delete(v.ring);
      };
    }
  }

  /** a medal that is touched stops ringing */
  touch(id: number, at = this.ctx?.currentTime ?? 0) {
    const old = this.rings.get(id);
    if (!old) return;
    this.rings.delete(id);
    old.gain.gain.setTargetAtTime(0, at, 0.012);
    old.src.stop(at + 0.08);
  }

  /** a medal struck the tray, its side or other medals (hopper.ts); heard at the pace it happened, one frame behind the picture */
  impact(hit: Hit) {
    if (this.machine !== 2 && this.audible(hit)) this.medals(strike(hit), Math.max(0, hit.at + STRIKE_LAG_MS - performance.now()) / 1000);
  }

  /** medals put in through the slot */
  insert(n: number) {
    this.log(`insert${n}`);
    if (this.machine !== 2) this.medals(inserting(n, INSERT_MS));
  }

  /** a double handful goes from the tray into the box */
  scoop(n: number) {
    this.log(`scoop${n}`);
    this.medals(scooping(n));
  }

  /** the hopper pays `n` medals, the first in the tray HOPPER_START_MS after `after` s */
  private hopper(n: number, after = 0) {
    this.log(`hopper${n}`, after);
    this.medals(payout(n, PAY_MS[this.machine]), after);
  }

  // ------------------------------------------------------------ music
  private scene_: Scene = null;
  private music: { cue: CueId; file: string; src: AudioBufferSourceNode; gain: GainNode; at: number } | null = null;
  /** the music follows a visible state; null = no music. Safe to call before unlock (starts later). */
  scene(s: Scene) {
    if (s === this.scene_) return;
    this.scene_ = s;
    this.log(`scene:${s ?? 'none'}`);
    this.startScene();
  }
  /** audition a music cue's candidate (lab) */
  playMusic(cue: CueId, take?: number) {
    this.scene_ = null;
    void this.switchMusic(cue, take);
  }
  private startScene() {
    const cue = this.scene_ ? SCENE_CUE[this.scene_] : null;
    const selected = cue && (this.picks[cue] ?? SELECTED[cue]) !== undefined;
    void this.switchMusic(selected ? cue : null);
  }
  private musicReq = 0;
  private async switchMusic(cue: CueId | null, take?: number) {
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
  private startMusic(ctx: AudioContext, cue: CueId, file: Take, buf: AudioBuffer, t: number) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(db(file.db ?? 0), t + 0.5);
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
    const file = (BANK[m.cue].takes as Take[][]).flat().find((tk) => tk.file === m.file);
    if (!buf || !file) return;
    m.src.stop();
    m.gain.disconnect();
    this.startMusic(this.ctx, m.cue, file, buf, this.duckEnd);
  }

  // ------------------------------------------------------------ playing
  private log(cue: string, when = 0) {
    this.trace?.(cue, performance.now() + when * 1000);
  }
  /** record an input or reel event in the timing log (no sound) */
  mark(name: string, at = performance.now()) {
    this.trace?.('in:' + name, at);
  }

  private take(id: CueId, variant?: number, force?: number): Take[] {
    const takes = BANK[id].takes as Take[][];
    if (force !== undefined && takes[force]) return takes[force];
    const pick = this.picks[id] ?? SELECTED[id];
    if (pick !== undefined && takes[pick]) return takes[pick];
    return takes[variant !== undefined ? variant % takes.length : 0];
  }

  /**
   * Play a cue. Returns false if its sample is not loaded (the caller then synthesizes).
   * when: seconds from now; rate multiplies the take's rate; variant picks a take when the lab has none;
   * length ends the sound after that many seconds.
   */
  play(id: CueId, o: { when?: number; rate?: number; db?: number; variant?: number; take?: number; bus?: Bus; log?: string; length?: number } = {}): boolean {
    const ctx = this.ctx;
    const def: CueDef = BANK[id];
    if (o.log !== '') this.log(o.log ?? id, o.when ?? 0);
    if (!ctx) return true;
    const layers = this.take(id, o.variant, o.take).map((tk) => ({ ...tk, file: fileOf(tk.file, this.machine) }));
    if (!layers.every((tk) => this.buffers.has(tk.file))) return false;
    const t = ctx.currentTime + (o.when ?? 0);
    if (def.bus === 'op' && t < this.quietUntil) return true;
    const list = this.voices.get(id) ?? [];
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
    this.voices.set(id, list);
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
  private cut(...ids: CueId[]) {
    if (!this.ctx) return;
    for (const id of ids) for (const v of this.voices.get(id)?.splice(0) ?? []) this.fade(v, this.ctx.currentTime);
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

  /**
   * The screen goes dark before a result: one short sound and the music stops, the same whatever the result is.
   * The music stays out until the result's own sound ends; with no result sound it comes back by itself.
   */
  hold(ms: number) {
    this.play('hold');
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
  private noise(dur: number, freq: number, q: number, gain: number, bus: Bus, when = 0) {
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

  private tone(freq: number, dur: number, gain: number, bus: Bus, type: OscillatorType = 'sine', when = 0, slideTo?: number) {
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

  private notes(freqs: number[], gap: number, dur: number, gain: number, type: OscillatorType = 'triangle') {
    freqs.forEach((f, i) => this.tone(f, dur, gain, 'notice', type, i * gap));
  }

  // ------------------------------------------------------------ operation
  /** `held`: the player still holds it; `release` sounds when it is let go */
  bet(held = false) {
    // the next game has begun: a payout that still runs must not cover it
    this.cut('pay', 'payEnd', 'count', 'replay');
    if (!this.play('bet')) this.tone(1175, 0.12, 0.2, 'op', 'square');
    this.button(1, '', held);
  }

  /** a button goes down, and comes back after HELD_S unless the player holds it (then `release`) */
  button(variant: number, log = '', held = false) {
    this.play('press', { variant, log });
    if (!held) this.play('release', { variant, when: HELD_S, log: '' });
  }

  /** a held button is let go */
  release(variant: number) {
    this.play('release', { variant, log: '' });
  }

  /** the lever itself (mechanical). The start sound waits for the reels (spinStart). */
  lever() {
    if (!this.play('lever')) {
      this.noise(0.06, 1800, 1.2, 0.6, 'mech');
      this.tone(90, 0.08, 0.25, 'mech', 'square');
    }
  }

  /** reels start: the start sound and the motors. accelMs: reel run-up, for the motor pitch */
  spinStart(accelMs = 320) {
    if (!this.play('start')) this.tone(988, 0.12, 0.3, 'op', 'square');
    const ctx = this.ctx;
    this.log('motor');
    if (!ctx || this.motor) return;
    // stepping motors: a low hum and its octave (docs/research/sound-machines.md), rising with the reels
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, 0, 0.18]), new Float32Array([0, 1, 0.3]), { disableNormalization: true }));
    osc.frequency.setValueAtTime(20, t);
    osc.frequency.linearRampToValueAtTime(HUM_HZ[this.machine], t + accelMs / 1000);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(HUM, t + 0.08);
    osc.connect(gain).connect(this.bus.mech);
    osc.start(t);
    this.motor = { osc, gain, brakes: [] };
  }

  /** stop button pressed (electronic sound and the button's own click) */
  stop(reel = 0, held = false) {
    if (!this.play('stop', { log: `stop${reel}` })) this.tone(1320, 0.05, 0.3, 'op', 'square');
    this.button(reel, `press${reel}`, held);
  }

  /** a reel came to rest (brake click) */
  rest(reel = 0, when = 0) {
    if (!this.play('rest', { variant: reel, log: `rest${reel}`, when })) {
      this.tone(140, 0.07, 0.3, 'mech', 'sine', when, 70);
      this.noise(0.03, 2500, 1.5, 0.2, 'mech', when);
    }
    const m = this.motor;
    if (!m || !this.ctx) return;
    // A later press can brake first. Rewrite only the affected future envelope.
    const at = this.ctx.currentTime + when;
    m.brakes.push(at);
    m.brakes.sort((a, b) => a - b);
    const gain = m.gain.gain;
    gain.cancelScheduledValues(at);
    m.brakes.forEach((time, i) => {
      if (time >= at) gain.setTargetAtTime(HUM * Math.max(0, 2 - i) / 3, time, 0.01);
    });
  }

  spinEnd() {
    const ctx = this.ctx;
    if (!this.motor || !ctx) return;
    const { osc, gain, brakes } = this.motor;
    const end = Math.max(ctx.currentTime, ...brakes);
    gain.gain.setTargetAtTime(0, end, 0.01);
    osc.stop(end + 0.08);
    this.motor = null;
  }

  // ------------------------------------------------------------ wins
  /** payout of `count` medals, one step each and the last one its own sound; `overflow` of them go past the credit limit */
  pay(count: number, overflow = 0) {
    const ms = PAY_MS[this.machine];
    const n = Math.min(count, PAY_MAX);
    this.log(`pay${count}`);
    const last = ((n - 1) * ms) / 1000;
    if (n > 1) this.play('pay', { length: last, log: '' });
    if (!this.play('payEnd', { when: last, log: '' })) for (let i = 0; i < n; i++) this.tone(1320, 0.04, 0.12, 'pay', 'square', (i * ms) / 1000);
    if (overflow <= 0) return;
    if (this.machine === 2) this.play('count', { when: (n * ms) / 1000 });
    else this.hopper(overflow, (hopperDelay(count, overflow, ms) - HOPPER_START_MS) / 1000);
  }

  /** 精算: the credit leaves through the hopper into the tray, with no win sound */
  cashOut(count: number) {
    this.log(`cashout${count}`);
    this.cut('pay', 'payEnd', 'count', 'replay');
    this.hopper(count);
  }

  // ------------------------------------------------------------ the lending unit (all made here; its medals: medal-sound.ts)
  /** the panel answers a touch */
  panel(ok = true) {
    this.log(`panel:${ok}`);
    this.tone(ok ? 2093 : 740, 0.07, 0.07, 'op', 'sine');
    if (!ok) this.tone(740, 0.09, 0.07, 'op', 'sine', 0.13);
  }

  /** a motor behind the plate: hum and gear noise, `dur` s long */
  private gears(hz: number, dur: number, gain: number, when = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const t = ctx.currentTime + when;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(gain, t + 0.05);
    out.gain.setValueAtTime(gain, t + Math.max(0.06, dur - 0.08));
    out.gain.linearRampToValueAtTime(0, t + dur);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 1400;
    low.connect(out).connect(this.bus.mech);
    for (const [k, level] of [[1, 0.5], [2.02, 0.22], [5.1, 0.1]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(hz * k * 0.7, t);
      o.frequency.exponentialRampToValueAtTime(hz * k, t + 0.12);
      g.gain.value = level;
      o.connect(g).connect(low);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noiseBuf;
    hiss.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.8;
    hiss.connect(band).connect(out);
    hiss.start(t);
    hiss.stop(t + dur + 0.02);
  }

  /** a note is drawn in, read and stacked; `ms` in all */
  note(ms: number) {
    this.log('note');
    this.gears(150, 0.5, 0.1, 0.28); // rollers
    this.noise(0.35, 3200, 0.7, 0.05, 'mech', 0.28); // paper
    this.gears(95, 0.32, 0.12, ms / 1000 - 0.5); // stacker
    this.noise(0.04, 1300, 1.2, 0.2, 'mech', ms / 1000 - 0.18);
    this.tone(1568, 0.09, 0.07, 'op', 'sine', ms / 1000);
    this.tone(2093, 0.14, 0.07, 'op', 'sine', ms / 1000 + 0.09);
  }

  /** `n` medals leave the hopper from `delay` s on and slide `slide` s down the chute; where they land is `impact` */
  lend(n: number, delay: number, slide: number) {
    this.log(`lend${n}`);
    if (!n) this.play('count', { when: delay }); // straight to the medals held
    else this.medals(lending(n, LEND_MS, delay, slide, LEND_START_MS / 1000));
  }

  /** the card comes out of its slot */
  card() {
    this.log('card');
    this.gears(170, 0.45, 0.08);
    this.noise(0.03, 1900, 1.3, 0.14, 'mech', 0.42);
    for (let i = 0; i < 3; i++) this.tone(1760, 0.08, 0.06, 'op', 'sine', 0.5 + i * 0.22);
  }

  replay() {
    if (!this.play('replay')) {
      this.tone(880, 0.12, 0.15, 'pay', 'triangle');
      this.tone(1175, 0.12, 0.15, 'pay', 'triangle', 0.1);
    }
  }

  // ------------------------------------------------------------ machines 1 and 3: notice and bonus
  lamp() {
    if (!this.play('lamp')) [1568, 2093, 2637].forEach((f, i) => this.tone(f, 0.6, 0.18, 'notice', 'triangle', i * 0.05));
  }
  bonusStart(kind: 'BIG' | 'REG') {
    if (!this.play(kind === 'BIG' ? 'bonus.big' : 'bonus.reg')) this.notes([523, 659, 784, 1047], 0.1, 0.25, 0.16, 'square');
  }
  bonusEnd() {
    if (!this.play('bonus.end')) this.notes([784, 659, 523], 0.14, 0.28, 0.13);
  }

  // ------------------------------------------------------------ machine 2: presentation
  /** 前兆 begins: a low rumble */
  rumble() {
    if (!this.play('rumble')) {
      this.noise(0.9, 90, 0.7, 0.9, 'notice');
      this.tone(55, 0.8, 0.18, 'notice', 'sawtooth', 0, 40);
    }
  }

  /** lever effect by the role's tag (the current, provisional presentation) */
  effect(tag: string) {
    if (tag === 'cherry') this.fx('rock');
    else if (tag === 'suika') this.fx('lantern');
    else if (tag === 'chance') this.fx('pick2');
    else if (tag === 'scherry') this.fx('quake'), this.fx('pick4', 0.25);
    else this.log(`effect:${tag}`);
  }

  /** a lever show from the presentation: fx (lantern / rock / quake / pick0..5), AT notice and 継続ジャッジ tiers */
  leverShow(s: LeverShowLike) {
    if (s.fx && s.fx !== 'none') this.fx(s.fx);
    if (s.notice !== undefined && s.notice >= 0) this.play('notice', { rate: s.notice >= 5 ? 1.25 : 1, when: 0.05 });
    if (s.judgeTier !== undefined && s.judgeTier >= 0) this.play('notice', { rate: 0.8 + s.judgeTier * 0.08, when: 0.05, log: `judge${s.judgeTier}` });
  }

  /** lever effects. pick tiers 0..5 (白 青 黄 赤 金 虹) each have their own sound: higher, longer and fuller */
  fx(kind: string, when = 0) {
    const pick = /^pick(\d)$/.exec(kind);
    if (pick) {
      const tier = Number(pick[1]);
      const cue = `fx.pick${tier}`;
      if (!(cue in BANK) || !this.play(cue as CueId, { when, log: kind })) this.notes([988 * 2 ** (tier / 6)], 0, 0.25, 0.14, 'square');
    } else if (kind === 'lantern' || kind === 'rock' || kind === 'quake') {
      if (!this.play(`fx.${kind}`, { when })) this.noise(0.3, kind === 'quake' ? 90 : 600, 0.8, 0.7, 'notice', when);
    } else this.log(`fx:${kind}`);
  }

  /** 第1停止: ore lamp (red is higher) */
  ore(color: string) {
    if (color === 'blue' || color === 'red') this.play(`ore.${color}`);
  }
  /** 第3停止: 紅玉フラッシュ */
  flash() {
    if (!this.play('flash')) this.notes([2093, 2637], 0.04, 0.3, 0.14);
  }
  goOn() {
    this.play('goOn');
  }

  czStart() {
    if (!this.play('cz.start')) this.notes([523, 659, 784, 1047], 0.09, 0.22, 0.16, 'square');
  }
  win() {
    if (!this.play('win')) this.notes([784, 1047, 1319], 0.08, 0.3, 0.15, 'square');
  }
  atStart(ceiling = false) {
    if (ceiling) this.play('ceiling');
    else if (!this.play('at.start')) this.notes([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.11, 0.24, 0.16, 'square');
  }
  /** 上乗せ; big (100G, 虹) has its own sound */
  add(games = 10) {
    if (!this.play(games >= 100 ? 'add.big' : 'add', { log: `add${games}` })) this.notes([1568, 2093, 2637, 3136], 0.05, 0.3, 0.13);
  }
  cont() {
    if (!this.play('cont')) this.czStart();
  }
  fail() {
    if (!this.play('fail')) this.notes([392, 330, 262], 0.16, 0.3, 0.14);
  }
  atEnd() {
    if (!this.play('bonus.end', { log: 'atEnd' })) this.notes([784, 659, 523, 659, 784], 0.14, 0.28, 0.13);
  }
  limit() {
    this.play('limit');
  }
  // ------------------------------------------------------------ machine 3: presentation (tools/synth/m3.py)
  /** one of machine #3's presentation sounds: lantern drum dark mask0..5 board win start fail goon add addbig cont end notice judge */
  fox(name: string, o: { rate?: number; when?: number } = {}) {
    const cue = `m3.${name}`;
    if (cue in BANK) this.play(cue as CueId, { ...o, log: `fox:${name}` });
    else this.log(`fox:${name}`);
  }
  /** a navigation appeared (AT only) */
  nav() {
    this.play('nav');
  }
}
