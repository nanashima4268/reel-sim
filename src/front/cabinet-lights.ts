import { Color, type Vector3 } from 'three';
import type { CompiledReels } from '../engine/reels.ts';
import type { LcdCue } from './lcd/screen.ts';

// Colour, duration in ms, priority. Only public announcements can override a win.
const cues = {
  bell: [0xffae15, 980, 1],
  cherry: [0xff174a, 1100, 1],
  melon: [0x17ff88, 1200, 1],
  plum: [0xbe5cff, 900, 1],
  replay: [0x29aaff, 780, 1],
  pay: [0xffdf83, 850, 1],
  strong: [0xff145e, 1450, 2],
  chance: [0xe457ff, 1100, 2],
  notice: [0xffbc32, 1550, 3],
  cz: [0x38adff, 1550, 3],
  add: [0xffbd1a, 1800, 4],
  big: [0xffab16, 2700, 5],
  reg: [0x3ceaff, 2200, 5],
  rush: [0xff3320, 2400, 5],
  cont: [0x56ffd0, 1700, 4],
  finish: [0x9c94ff, 1250, 2],
} as const;
type Cue = keyof typeof cues;
const roles: Record<string, Cue> = {
  BL: 'bell',
  PL: 'plum',
  SU: 'melon',
  CH: 'cherry',
  SCH: 'strong',
  RP: 'replay',
  UP: 'replay',
  DN: 'replay',
  ONE: 'chance',
  CE0: 'chance',
  CE1: 'chance',
  CE2: 'chance',
  SE0: 'strong',
  SE1: 'strong',
};
// Measured on real machines (docs/research/cabinet-normal.md); the tones are our own.
const DIP_MS = 530;
const SWELL_MS = 800;
const TONE_MS = 4500;
const CROWN_TONES = { big: [0xffa21f, 0xff3d5c, 0x9a5cff, 0x2f9dff], reg: [0x22c8ff, 0x35e0b0] };
/** machine #2's crystals blink together on an announcement (docs/research/cabinet-medalless.md: 0.3-0.5 s on real machines) */
const BLINK_MS = 420;
/**
 * machine #2 in the 連続演出 and on a win, measured on real machines (docs/research/show-timing.md): the side lights
 * throb every 0.38 s, and run through the rainbow in 0.96 s for as long as a win is shown.
 */
const THROB_MS = 380;
const WHITE = new Color(1, 1, 1);
/** how fast the flash of a チャンスアップ settles (design value) */
const RAISE_MS = 200;
/** 継続ジャッジ, games 1 to 3: ever faster (design values) */
const JUDGE_THROB_MS = [1100, 650, THROB_MS];
const RAINBOW_MS = 960;
/** as long as the title stays (TIMING.major in lcd/screen.ts); the reels' next start ends both */
const WIN_MS = 3600;
/** how fast the jump at a lever or a stop dies away (design value) */
const KICK_MS = 160;
/**
 * machine #2 left alone, measured on a real machine's demo (docs/research/cabinet-lights.md): a band of light climbs the
 * side lights every 1.1 s, 0.45 s from the bottom to the top, and leaves 0.18 of the light between two bands.
 */
const REST_MS = 1100;
const REST_CLIMB = 0.45 / 1.1;
const REST_LOW = 0.18;
/** how long nobody has played before it starts, and how softly (design values) */
const REST_AFTER_MS = 20000;
const REST_FADE_MS = 1000;
/** machine #2's end screen, measured on the same machine: the lights go out with the cut, come back in 0.8 s at half the light, and stay */
const END_DARK_MS = 100;
const END_RISE_MS = 800;
const END_LEVEL = 0.5;
const GUIDE_SWELL_MS = 1500;
const GUIDE_BLINK_MS = 450;
/**
 * machine #3, the pause before a result: the side lights change colour about every 0.1 s (measured on 2010 machines,
 * docs/research/lcd-motion-2010.md). The same for every result. Amber, vermilion, violet, teal, gold: no white.
 */
const HOLD_STEP_MS = 100;
/** machine #3, one step at every lever and stop of the 面合わせ and the 面比べ: the same order whatever was drawn (docs/research/show-timing.md) */
const DUEL_TONES = [0xff4a1c, 0xffa21f, 0xa05cff, 0x22d8c0];
const HOLD_TONES = [0xffa21f, 0xff4a1c, 0xa05cff, 0x22d8c0, 0xffd23a];
type Mode = 'normal' | 'big' | 'reg' | 'rush' | 'cz' | 'notice';

// The input here is the stopped display. A wildcard doesn't light an unrelated symbol.
export function winningRows(reels: CompiledReels, stops: number[], completed: number) {
  const rows = [0, 0, 0];
  let cue: Cue = 'pay';
  for (const [i, pattern] of reels.pattern.entries()) {
    if (!(completed & (1 << i))) continue;
    const role = roles[reels.roles[i].id];
    if (role && cues[role][2] >= cues[cue][2]) cue = role;
    for (const line of reels.lines) {
      if (!pattern.every((want, r) => want === -1 || reels.symbolAt(r, stops[r], line[r]) === want)) continue;
      pattern.forEach((want, r) => {
        if (want !== -1) rows[r] |= 1 << line[r];
      });
    }
  }
  return { rows, cue };
}

export class CabinetLights {
  mode: Mode = 'normal';
  private effect: Cue | null = null;
  private start = 0;
  private rows = [0, 0, 0];
  private winAt = -Infinity;
  private readonly base = new Color();
  private readonly accent = new Color();
  private strength = 0;
  private progress = 0;
  /** machine #1: only the panels and reels are lit in normal play, the crown joins in during a bonus */
  private readonly quiet: boolean;
  /** machine #2: the colour and brightness of the picture now on the screen, and how far the pause before an outcome has darkened it */
  readonly scene = new Color(0);
  veil = 0;
  /** machine #2: the 連続演出 or the 継続ジャッジ is on the screen; the last lever or stop in it; since when a win has been shown */
  private rushing = false;
  /** machine #2: one throb of the side lights now, ms */
  private throb = THROB_MS;
  private beatAt = 0;
  /** machines #2 and #3: チャンスアップ told so far in the 連続演出, and when the last one was */
  private raised = 0;
  private raisedAt = -1e9;
  private wonAt = Infinity;
  /** machine #3: the 面合わせ or the 面比べ is on the screen, and how often the reels started or stopped in it */
  duel = false;
  private beats = 0;
  /** machine #2: since when nobody has played, and since when the end screen has been up (Infinity: not now) */
  idleSince = Infinity;
  private endAt = Infinity;
  private holdFrom = 0;
  private holdUntil = 0;

  constructor(quiet = false) {
    this.quiet = quiet;
  }

  spin() {
    this.effect = null;
    this.winAt = -Infinity;
    this.endAt = Infinity;
  }

  /**
   * machine #2: the reels started or one was stopped, whatever was drawn. Only the 連続演出 and the 継続ジャッジ answer, and machine #3's duels. A win's rainbow
   * ends here with its title, not at the lever: the reels may still have to wait.
   */
  beat(now: number) {
    this.wonAt = Infinity;
    if (this.rushing || this.duel) this.beatAt = now;
    this.beats = this.duel ? this.beats + 1 : 0;
  }

  /** machines #2 and #3: how many チャンスアップ the 連続演出 on the screen has told */
  raise(n: number, now: number, live: boolean) {
    // a restored game shows what is lit, without the flash
    if (n > this.raised) this.raisedAt = live ? now : -1e9;
    this.raised = n;
  }

  /** machine #3: the pause before a result, from now for ms */
  hold(now: number, ms: number) {
    this.holdFrom = now;
    this.holdUntil = now + ms;
  }

  play(cue: Cue, now: number) {
    if (this.effect && now - this.start < cues[this.effect][1] && cues[this.effect][2] > cues[cue][2]) return;
    this.effect = cue;
    this.start = now;
  }

  win(reels: CompiledReels, stops: number[], completed: number, now: number) {
    if (!completed) return;
    const hit = winningRows(reels, stops, completed);
    this.rows = hit.rows;
    this.winAt = now;
    this.play(hit.cue, now);
  }

  // Use the LCD's timed cue, including its dramatic pause, never its pending outcome.
  lcd(c: LcdCue, now: number) {
    if (c.cue === 'endScreen') this.endAt = now;
    else if (c.cue === 'stage') {
      this.endAt = Infinity;
      this.rushing = c.stage === 'rush' || c.stage === 'shot' || c.stage === 'judge';
      this.throb = c.stage === 'judge' ? JUDGE_THROB_MS[(c.step ?? 3) - 1] : THROB_MS;
      this.mode = c.stage === 'at' || c.stage === 'judge' ? 'rush' : c.stage === 'cz' ? 'cz' : 'normal';
    } else if (c.cue === 'ore') this.play(c.color === 'red' ? 'strong' : 'replay', now);
    else if (c.cue === 'flash' || c.cue === 'pick') this.play('chance', now);
    else if (c.cue === 'result') {
      // the way into an AT, or on with it, is a rainbow; a CZ stays red
      if (c.kind === 'czWin' || c.kind === 'cont' || c.kind === 'limit' || (c.kind === 'add' && c.tier! >= 5) || (c.kind === 'preWin' && c.target !== 'cz')) this.wonAt = now;
      if (c.kind === 'preWin' || c.kind === 'czWin') this.play(c.target === 'cz' ? 'cz' : 'rush', now);
      else if (c.kind === 'add' || c.kind === 'cont') this.play(c.kind, now);
      else if (c.kind === 'end' || c.kind === 'limit') this.play('finish', now);
    }
  }

  frame(t: number, theme: Color, reels: { rowLight: Vector3 }[], calm: boolean) {
    if (this.mode === 'normal') this.base.copy(theme);
    else this.base.setHex(cues[this.mode][0]);
    const age = t - this.winAt;
    if (this.quiet) {
      // the paid symbols' LEDs dip and return twice; the rest of the machine stays as it is
      const dip = age >= 0 && age < 2 * DIP_MS ? 0.5 - 0.5 * Math.cos((2 * Math.PI * age) / DIP_MS) : 0;
      reels.forEach(({ rowLight }, r) => {
        for (let j = 0; j < 3; j++) rowLight.setComponent(j, 1 - (this.rows[r] & (1 << j) ? dip * (calm ? 0.2 : 0.42) : 0));
      });
    }
    // machines #2 and #3: the reel LEDs keep still on a win. None of the 2009-2010 ART and medal-less machines
    // filmed (7 machines) changed a symbol's light for a small win (docs/research/cabinet-lights.md)
    if (!this.quiet) for (const { rowLight } of reels) rowLight.set(1, 1, 1);
    this.strength = 0;
    if (!this.effect) return;
    const [hex, duration] = cues[this.effect];
    const u = (t - this.start) / duration;
    if (u >= 1) {
      this.effect = null;
      return;
    }
    if (u < 0) return;
    this.progress = u;
    this.strength = Math.min(1, u * 10, (1 - u) * 4);
    this.accent.setHex(hex);
  }

  /** The crown of machine #1 at `x` (0 left, 1 right): dark in normal play, and nothing in it answers the bonus lamp. */
  crown(out: Color, t: number, x: number, calm: boolean) {
    if (this.mode !== 'big' && this.mode !== 'reg') return out.setScalar(0);
    const tones = CROWN_TONES[this.mode];
    const at = t / TONE_MS;
    const mix = Math.min(1, (at % 1) * 8);
    out.setHex(tones[(Math.floor(at) + tones.length - 1) % tones.length]).lerp(this.accent.setHex(tones[Math.floor(at) % tones.length]), mix);
    const swell = calm ? 0.8 : 0.72 + 0.28 * Math.cos(2 * Math.PI * (t / SWELL_MS - Math.abs(x - 0.5) * 0.5));
    return out.multiplyScalar(swell);
  }

  /**
   * The crystals of machine #2 at `x` (0 console, 1 top stone). They take the colour of what the screen shows, go out
   * with it during the pause before an outcome, and blink as one on an announcement. In the 連続演出 and the
   * 継続ジャッジ they throb, and jump at the lever and at every stop, and the way into an AT is a rainbow. A チャンスアップ
   * lights a third of them, from below, until the 連続演出 ends. On the end screen they stay at half their light, and when
   * nobody plays bands of light climb them. They know nothing the presentation hasn't told.
   */
  crystal(out: Color, t: number, x: number, calm: boolean) {
    if (!calm && t >= this.wonAt && t < this.wonAt + WIN_MS) return out.setHSL((((t - this.wonAt) / RAINBOW_MS - x * 0.4) % 1 + 1) % 1, 1, 0.5);
    if (t >= this.endAt) {
      const rise = calm ? 1 : Math.min(1, Math.max(0, (t - this.endAt - END_DARK_MS) / END_RISE_MS));
      return out.copy(this.scene).multiplyScalar(END_LEVEL * rise * (1 - this.veil));
    }
    let level = calm ? 0.92 : 0.9 + 0.1 * Math.cos(2 * Math.PI * (t / 4700 - x * 0.6));
    if (this.rushing && !calm) {
      const age = t - this.beatAt;
      level = 0.56 + 0.44 * Math.cos((2 * Math.PI * age) / this.throb) + 0.9 * Math.exp(-age / KICK_MS);
    }
    const rest = t - this.idleSince - REST_AFTER_MS;
    if (rest > 0 && !calm && !this.rushing && this.mode === 'normal') {
      const band = REST_LOW + (1 - REST_LOW) * (0.5 + 0.5 * Math.cos(2 * Math.PI * (t / REST_MS - x * REST_CLIMB)));
      level += (band - level) * Math.min(1, rest / REST_FADE_MS);
    }
    if (this.raised) {
      // a third of the crystal per チャンスアップ, in the title's colour: it flashes up white and stays
      if (x <= this.raised / 3 + 0.01) return out.copy(this.scene).lerp(WHITE, calm ? 0 : 0.92 * Math.exp(-(t - this.raisedAt) / RAISE_MS)).multiplyScalar(1.5 * (1 - this.veil));
      level *= 0.35;
    }
    if (this.effect && this.strength && !(this.rushing && cues[this.effect][2] < 3)) {
      const age = t - this.start;
      if (this.effect === 'finish') level *= 1 - 0.75 * this.strength;
      else if (cues[this.effect][2] >= 2) level *= calm ? 1.25 : 0.82 + 0.62 * Math.tanh(4 * Math.cos((2 * Math.PI * age) / BLINK_MS));
    }
    return out.copy(this.scene).multiplyScalar(level * (1 - this.veil));
  }

  /**
   * The side light guides of machine #3 at `x` (0 bottom, 1 top): a low glow in normal play, a slow swell in the
   * ART, another colour at every lever and stop of a duel, and one blink of the whole guide on an announcement (docs/research/cabinet-art-look.md: 1.4-1.6 s and 0.45 s on real machines).
   */
  guide(out: Color, t: number, x: number, calm: boolean) {
    if (t >= this.holdFrom && t < this.holdUntil) {
      // with reduced motion: one steady colour, no 0.1 s changes
      const k = calm ? 0 : Math.floor((t - this.holdFrom) / HOLD_STEP_MS);
      return out.setHex(HOLD_TONES[k % HOLD_TONES.length]).multiplyScalar(calm ? 0.45 : 0.85);
    }
    const lively = this.mode !== 'normal';
    const wave = calm ? 0 : Math.cos(2 * Math.PI * (t / GUIDE_SWELL_MS - x * (lively ? 0.8 : 0.3)));
    out.copy(this.base).multiplyScalar(lively ? 0.6 + 0.3 * wave : 0.2 + 0.03 * wave);
    if (this.duel && !calm) out.setHex(DUEL_TONES[this.beats % DUEL_TONES.length]).multiplyScalar(0.6 + 0.6 * Math.exp(-(t - this.beatAt) / KICK_MS));
    if (this.duel && this.raised) {
      // as on machine #2: a third for every チャンスアップ, in warm amber
      if (x <= this.raised / 3 + 0.01) return out.setHex(0xffa21f).lerp(WHITE, calm ? 0.15 : 0.15 + 0.8 * Math.exp(-(t - this.raisedAt) / RAISE_MS)).multiplyScalar(1.15);
      out.multiplyScalar(0.45);
    }
    if (!this.effect || !this.strength) return out;
    const weight = cues[this.effect][2];
    // the side lights of 2009-2010 ART machines go on unchanged through a small win (3 machines, docs/research/cabinet-lights.md)
    if (weight < 2) return out;
    const blink = calm || this.effect === 'finish' ? 0.6 : 0.62 + 0.42 * Math.tanh(4 * Math.cos((2 * Math.PI * (t - this.start)) / GUIDE_BLINK_MS));
    return out.lerp(this.accent, this.strength).multiplyScalar(1 + (blink - 1) * this.strength);
  }
}
