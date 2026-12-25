/**
 * Cabinet sound: samples (public/sounds, picked in sound-bank.ts), with synthesized fallbacks.
 * Plan and rules: docs/specs/sound.md. Sound never reads or draws from the game's random streams; variation is
 * deterministic (per reel, round robin) so the same play gives the same sounds.
 *
 * The slot machines' sounds; the mixer they go through is mixer.ts.
 */
import { cardOut, lenderBank, noteIn } from './lender-sound.ts';
import { audible, HOPPER_START_MS, inserting, lending, medalBank, payout, recess, scooping, strike, type Hit } from './medal-sound.ts';
import { db, Mixer, type Store } from './mixer.ts';
import { BANK, SELECTED, SCENE_CUE, effectsOf, fileOf, type CueId, type MachineNo, type Scene } from './sound-bank.ts';
export { DEFAULT_SOUND, parseSoundSettings, SOUND_KEY, SOUND_LAB_KEY, stepGain, type SoundSettings } from './mixer.ts';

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

export class Sound extends Mixer<CueId, Exclude<Scene, null>> {
  private motor: { osc: OscillatorNode; gain: GainNode; brakes: number[] } | null = null;
  /** whose sound set plays. Set before unlock(). */
  machine: MachineNo = 1;

  constructor(store?: Store) {
    super({ bank: BANK, selected: SELECTED, scenes: SCENE_CUE, computedDb: MEDAL_DB, effects: () => effectsOf(this.machine), file: (name) => fileOf(name, this.machine) }, store);
  }
  /** a confirmation sound after a volume change (only once unlocked) */
  preview(kind: 'level' | 'music' = 'level') {
    if (kind === 'music') this.play('bonus.end', { bus: 'music' });
    else this.play('confirm');
  }

  // ------------------------------------------------------------ medals (medal-sound.ts: computed, not recorded)
  private audible = audible();

  protected impulse(rate: number) {
    return recess(rate);
  }
  protected *computed(rate: number) {
    yield* lenderBank(rate);
    if (this.machine !== 2) yield* medalBank(rate);
  }

  /** a medal struck the tray, its side or other medals (hopper.ts); heard at the pace it happened, one frame behind the picture */
  impact(hit: Hit) {
    if (this.machine !== 2 && this.audible(hit)) this.voices(strike(hit), Math.max(0, hit.at + STRIKE_LAG_MS - performance.now()) / 1000);
  }

  /** a medal that is touched stops ringing */
  touch(id: number) {
    this.damp(id);
  }

  /** medals put in through the slot */
  insert(n: number) {
    this.log(`insert${n}`);
    if (this.machine !== 2) this.voices(inserting(n, INSERT_MS));
  }

  /** a double handful goes from the tray into the box */
  scoop(n: number) {
    this.log(`scoop${n}`);
    this.voices(scooping(n));
  }

  /** the hopper pays `n` medals, the first in the tray HOPPER_START_MS after `after` s */
  private hopper(n: number, after = 0) {
    this.log(`hopper${n}`, after);
    this.voices(payout(n, PAY_MS[this.machine]), after);
  }

  /** the screen goes dark before a result: one short sound and the music stops, the same whatever the result is */
  hold(ms: number) {
    this.play('hold');
    this.hush(ms);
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

  // ------------------------------------------------------------ the lending unit (motors, paper and card: lender-sound.ts; its medals: medal-sound.ts)
  /** the panel answers a touch */
  panel(ok = true) {
    this.log(`panel:${ok}`);
    this.tone(ok ? 2093 : 740, 0.07, 0.07, 'op', 'sine');
    if (!ok) this.tone(740, 0.09, 0.07, 'op', 'sine', 0.13);
  }

  /** a note is drawn in, read and stacked; `ms` until it is counted */
  note(ms: number) {
    this.log('note');
    this.voices(noteIn(0.4));
    this.tone(1568, 0.09, 0.07, 'op', 'sine', ms / 1000);
    this.tone(2093, 0.14, 0.07, 'op', 'sine', ms / 1000 + 0.09);
  }

  /** `n` medals leave the hopper from `delay` s on and slide `slide` s down the chute; where they land is `impact` */
  lend(n: number, delay: number, slide: number) {
    this.log(`lend${n}`);
    if (!n) this.play('count', { when: delay }); // straight to the medals held
    else this.voices(lending(n, LEND_MS, delay, slide, LEND_START_MS / 1000));
  }

  /** the card comes out of its slot */
  card() {
    this.log('card');
    this.voices(cardOut(0.4));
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
