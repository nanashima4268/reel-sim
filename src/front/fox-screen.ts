import type { ArtState } from '../engine/art.ts';
import type { FoxLever, FoxOutcome, FoxStage } from '../engine/show-m3.ts';
import type { FoxScene } from './fox-bits.ts';

/**
 * Machine #3's LCD picture (docs/specs/presentation-m3.md): a 2D canvas laid out in millimetres of the 210 x 155 mm screen,
 * with the sizes measured on machines of 2009-2010 (docs/research/cabinet-art-look.md). It draws only what the player is
 * being told: the stage the presentation lottery shows, the results after their pause, and the counts of a running ART.
 */
export const SCREEN_W = 210;
export const SCREEN_H = 155;

export interface FoxView {
  stage: FoxStage;
  mode: string;
  /** a running ART as the player knows it (null before it is announced) */
  art: { state: ArtState; left: number; set: number; net: number } | null;
  /** press number (1..3) per reel, or null */
  nav: number[] | null;
  stopped: boolean[];
  /** the reels are spinning or being stopped */
  playing: boolean;
}

type Picture = 'street' | 'dancer-white' | 'dancer-black' | 'mask-white' | 'mask-black';
const PICTURES: Picture[] = ['street', 'dancer-white', 'dancer-black', 'mask-white', 'mask-black'];

/** a stage of the show; the 面合わせ and its end are a place of their own */
type Place = FoxScene['place'];
/** what lies over the street picture where the solid scene of a place is missing */
const STAND_IN: Record<Place, string> = { street: '', wood: 'rgba(6,30,44,0.6)', masks: 'rgba(6,14,30,0.8)', stage: 'rgba(90,10,14,0.6)' };

/** expectation colours, white..rainbow (rainbow is drawn as a gradient) */
const TIER = ['#f3efe4', '#3f9bff', '#ffd23a', '#ff3b2f', '#ffbf1f', 'rainbow'];
const RAINBOW = ['#ff3b3b', '#ffb02e', '#ffe94a', '#4ee06a', '#3fa8ff', '#b05cff'];
const STEP_KANJI = ['', '壱', '弐', '参'];
/** fonts loaded by slot.ts for the shrine layout */
const BRUSH = 'Matsuri, serif';
const ROUND = 'Omatsuri, sans-serif';

/**
 * Times in ms, as measured on machines of 2009-2010 (docs/research/lcd-motion-2010.md): a cut-in arrives in 0.2 s and leaves
 * by a cut; a name band slides in (0.25-0.5 s) and holds about 1 s; a big title gathers light, then comes letter by letter
 * (0.1-0.2 s each), holds 1.2-1.8 s and is blown away (0.5-0.7 s); an added number lands within 0.2 s and holds about 1 s.
 * Bright bridges between shots are amber here, never white (the one white flash belongs to machine #2).
 */
const T = { cutIn: 200, cut: 1500, bandIn: 350, bandHold: 1000, bandOut: 250, gather: 600, letter: 150, titleHold: 1500, blow: 500, land: 150, addHold: 1000, addOut: 150, bloom: 250, dissolve: 500, approach: 300 };
const titleMs = (text: string) => T.gather + [...text].length * T.letter + T.titleHold + T.blow;

/** something shown for a while: `at` start (ms), `ms` length */
type Shot =
  | { kind: 'band'; at: number; ms: number; text: string }
  | { kind: 'bloom'; at: number; ms: number }
  | { kind: 'cut'; at: number; ms: number; tier: number }
  | { kind: 'lantern' | 'drum' | 'dark' | 'flash'; at: number; ms: number }
  | { kind: 'title'; at: number; ms: number; text: string; sub: string; tier: number }
  | { kind: 'add'; at: number; ms: number; games: number; tier: number }
  | { kind: 'part'; at: number; ms: number }
  | { kind: 'battle'; at: number; ms: number; win: boolean };

/** the duel: how far each dancer stands from the middle in its three games, mm */
const CLOSE = [0, 37, 31, 26];

const ease = (u: number) => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;
/** `a` with `k` of `b` in it (both #rrggbb) */
const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));

/** the names of stages that slide in on a band (nameOf) */
const NAMES = ['狐の嫁入り', '宵宮', '面合わせ', '祭りの支度', '面比べ'];

/** `wordsOf` a picture without any */
const NO_WORDS = JSON.stringify([null, null, null, null, null, null, null]);

/** heights on the screen from and to, in mm */
type Rows = [number, number];
const ALL: Rows = [0, SCREEN_H];
const join = (a: Rows | null, b: Rows | null): Rows | null => (a && b ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : (a ?? b));

/** over the solid scenes: the rows in which a shot moves at `t` ms, or which of its still pictures it holds */
function motion(s: Shot, t: number): Rows | number {
  if (s.kind === 'band') return t < T.bandIn || t > T.bandIn + T.bandHold ? [55, 93] : 0;
  if (s.kind === 'cut') return t < T.cutIn ? ALL : 0;
  if (s.kind === 'title') return t <= T.gather + [...s.text].length * T.letter || t > s.ms - T.blow ? ALL : 0;
  if (s.kind === 'add') return t < T.land || t > s.ms - T.addOut ? ALL : t > T.land + 500 ? 1 : 0;
  return s.kind === 'lantern' ? [0, 24] : ALL;
}
/** these draw nothing over the solid scenes, which show them */
const unseen = (s: Shot) => s.kind === 'part' || s.kind === 'battle';

const loaded = new Map<Picture, HTMLImageElement>();
/** each picture is fetched once, in the way three's loader fetches it for the solid scenes */
function picture(p: Picture) {
  const img = loaded.get(p) ?? Object.assign(new Image(), { crossOrigin: 'anonymous', src: `/lcd/fox-${p}.webp` });
  loaded.set(p, img);
  return img;
}

export class FoxScreen {
  /** FoxPicture draws the solid scenes under this canvas, which then holds only the words */
  under = false;
  /** what the solid scenes have to show now, or null without them */
  scene3: FoxScene | null = null;
  /** whether the last frame drew on the canvas: while only the solid scene moves, the words stay as they are */
  redrawn = true;
  /** over the solid scenes: there are no words at the moment */
  blank = false;
  /** 1..0 while the picture before a change of place still shows through */
  fade = 0;
  private words = '';
  /** where the last frame moved, and what has changed since the pixels were last taken */
  private moved: Rows | null = null;
  private dirty: Rows | null = ALL;
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly pics = new Map<Picture, HTMLImageElement>();
  private shots: Shot[] = [];
  /** the normal scene last shown: the プレ前兆 keeps it */
  private scene = 0;
  /** first-stop lantern colour of this game */
  private lamp: FoxLever['lamp'] = 'none';
  /** AT add told at the lever (tier 3 or 5) until the result */
  private notice = -1;
  private judge = -1;
  private end: { sets: number; games: number; net: number } | null = null;
  private endAt: { at: number; end: { sets: number; games: number; net: number } } | null = null;
  private nextLamp: FoxLever['lamp'] = 'none';
  private flash = false;
  private drawnAt = -1e9;
  private still = '';
  /** what the last frame showed: its picture and name, and a copy of it to dissolve from */
  private shownPic = '';
  private shownName = '';
  private shownStage = '';
  private readonly snap: HTMLCanvasElement;
  private dissolveAt = -1e9;
  /** when the stage or its step began, and the gap the masks come from */
  private stepAt = -1e9;
  private gapFrom = 70;
  private gapNow = 70;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // the words are read back in play (pixels)
    this.g = canvas.getContext('2d', { willReadFrequently: true })!;
    this.snap = document.createElement('canvas');
    this.snap.width = canvas.width;
    this.snap.height = canvas.height;
    for (const p of PICTURES) {
      const img = picture(p);
      img.addEventListener('load', () => (this.still = ''));
      this.pics.set(p, img);
    }
  }

  lever(now: number, l: FoxLever) {
    this.end = null;
    this.lamp = 'none';
    this.notice = l.notice;
    this.judge = l.judgeTier;
    this.nextLamp = l.lamp;
    this.flash = l.flash;
    const fx = l.fx;
    if (fx === 'lantern' || fx === 'drum' || fx === 'dark') this.shots.push({ kind: fx, at: now, ms: fx === 'dark' ? 1100 : 1300 });
    else if (fx.startsWith('mask')) this.shots.push({ kind: 'cut', at: now + 60, ms: T.cut, tier: Number(fx.slice(4)) });
  }


  /** `n` = how many reels are stopped now */
  stop(now: number, n: number) {
    if (n === 1) this.lamp = this.nextLamp;
    if (n === 3 && this.flash) this.shots.push({ kind: 'flash', at: now, ms: 520 });
  }

  /** a result, shown when its pause ends. `end` = the summary of an ART that ended */
  outcome(now: number, o: FoxOutcome, end?: { sets: number; games: number; net: number }) {
    const at = now + ('hold' in o ? o.hold : 0);
    // a result the boards close over shows once they open again (close 0.28 s + 1.5 s)
    const after = at + 1800;
    const title = (when: number, text: string, sub: string, tier: number) => this.shots.push({ kind: 'title', at: when, ms: titleMs(text), text, sub, tier });
    if ((o.kind === 'preWin' && o.target === 'art') || o.kind === 'artWin') title(after, '狐宵祭', 'ART', 4);
    else if (o.kind === 'preFail' && !o.quiet) this.shots.push({ kind: 'part', at, ms: 1600 });
    else if (o.kind === 'preGoOn') this.shots.push({ kind: 'band', at, ms: T.bandIn + T.bandHold + T.bandOut, text: 'まだ続く' });
    else if (o.kind === 'add') this.shots.push({ kind: 'add', at, ms: T.land + T.addHold + T.addOut, games: o.games, tier: o.tier });
    else if (o.kind === 'cont') {
      this.shots.push({ kind: 'battle', at, ms: 1800, win: true });
      title(after, '継続', `第${o.set}幕`, 4);
    } else if (o.kind === 'end') {
      this.shots.push({ kind: 'battle', at, ms: 1800, win: false });
      title(at + 900, '終幕', '', 0);
      if (end) this.endAt = { at: at + 900 + titleMs('終幕'), end };
    }
    if (o.kind === 'add' || o.kind === 'cont' || o.kind === 'end') this.notice = -1;
  }

  /** Draws when something moves (at most `fps`); returns whether the canvas changed. */
  /** resolves when the street is there (or cannot be had), the backdrop of a machine at rest */
  async loaded() {
    await this.pics.get('street')?.decode().catch(() => undefined);
  }

  frame(now: number, v: FoxView, fps = 30): boolean {
    if (this.endAt && now >= this.endAt.at) ((this.end = this.endAt.end), (this.endAt = null));
    this.shots = this.shots.filter((s) => now < s.at + s.ms);
    const place = this.place(v, now);
    this.change(v.stage, v, `${place}:${this.mood(v.stage)}`, now);
    const pulses = v.stage.kind === 'art' || v.stage.kind === 'held' || (v.stage.kind === 'normal' && v.stage.fires > 0);
    const busy = this.under || pulses || this.shots.some((s) => now >= s.at) || now - this.dissolveAt < T.dissolve || v.stage.kind === 'pre';
    const key = JSON.stringify([v.stage, v.mode, v.art, v.nav, v.stopped, v.playing, this.lamp, this.notice, this.judge, this.end]);
    // the flat backdrop drifts slowly: 8 frames a second are enough when nothing else moves
    const every = busy ? 1000 / fps : 125;
    if (key === this.still && now - this.drawnAt < every - 2) return false;
    this.still = key;
    this.drawnAt = now;
    const words = this.wordsOf(v, now);
    const moves = this.moves(v, now);
    // what was moving has to be drawn once more where it came to rest, or cleared away
    const changed = words !== this.words ? ALL : join(moves, this.moved);
    this.dirty = join(this.dirty, changed);
    this.redrawn = !this.under || !this.scene3 || !!changed;
    this.words = words;
    this.moved = moves;
    this.blank = this.under && !moves && words === NO_WORDS;
    if (this.redrawn) this.draw(now, v, place);
    this.fade = this.under ? Math.max(0, 1 - (now - this.dissolveAt) / T.dissolve) : 0;
    this.scene3 = this.under ? this.solid(v, place, now) : null;
    return true;
  }

  /** over the solid scenes: what `draw` writes, but for what moves: the same words need not be drawn and sent again */
  private wordsOf(v: FoxView, now: number): string {
    const st = v.stage;
    const normal = v.mode === 'normal';
    const orders = v.nav || (st.kind === 'prep' && v.playing);
    const shots = this.shots.filter((s) => now >= s.at && !unseen(s)).map((s) => [s.kind, s.at, motion(s, now - s.at)]);
    return JSON.stringify([
      st.kind === 'held' ? st.kind : st.kind === 'pre' && st.phase !== 'pre' ? [st.phase, st.step, st.title] : null,
      normal ? null : v.mode,
      orders ? [v.nav, v.stopped] : null,
      this.end && normal && !v.playing ? this.end : null,
      normal && st.kind === 'art' && st.battle ? [st.battle, this.judge, !!this.active('battle', now)] : null,
      normal && v.art && st.kind !== 'held' ? [v.art, this.lamp] : null,
      shots.length ? shots : null,
    ]);
  }

  /** over the solid scenes: the rows in which something moves; must cover all that `draw` places by the time */
  private moves(v: FoxView, now: number): Rows | null {
    const st = v.stage;
    let rows: Rows | null = null;
    if (st.kind === 'held') rows = [22, 116];
    if (st.kind === 'normal' && st.fires) rows = [7, 29];
    if (v.mode === 'normal') {
      if (v.art && st.kind !== 'held') rows = join(rows, [0, 56]); // the hanging lanterns
      // the glowing frame
      if (this.notice >= 0 || (st.kind === 'art' && st.battle === 3 && this.judge >= 0)) rows = ALL;
    }
    for (const s of this.shots) {
      const m = now >= s.at && !unseen(s) ? motion(s, now - s.at) : 0;
      if (typeof m !== 'number') rows = join(rows, m);
    }
    return rows;
  }

  /**
   * The rows of the canvas that changed since the last call, as pixels: sending those to the GPU does not hold up a phone,
   * the canvas itself does (docs/research/rendering.md). `y` = the first row from the top.
   */
  changes(): { y: number; rows: number; data: Uint8ClampedArray } | null {
    if (!this.dirty) return null;
    const { width, height } = this.canvas;
    const k = width / SCREEN_W;
    const y = Math.max(0, Math.floor(this.dirty[0] * k) - 1);
    const rows = Math.min(height, Math.ceil(this.dirty[1] * k) + 1) - y;
    this.dirty = null;
    return { y, rows, data: this.g.getImageData(0, y, width, rows).data };
  }

  /**
   * Makes the words and pictures that are always the same, while loading: made in play, each held up a phone for about 45 ms
   * at the moment it appeared (docs/research/rendering.md). Only over the solid scenes.
   */
  ready() {
    if (!this.under || this.kept) return;
    const now = 1e6;
    const since = (ms: number) => ({ at: now - ms, ms: 1e4 });
    for (const text of [...NAMES, 'まだ続く']) this.shot({ kind: 'band', ...since(500), text }, now);
    for (const [text, sub, tier] of [['狐宵祭', 'ART', 4], ['継続', '第2幕', 4], ['終幕', '', 0]] as const) this.shot({ kind: 'title', ...since(2000), text, sub, tier }, now);
    this.shot({ kind: 'cut', ...since(500), tier: 0 }, now);
    for (const tier of [4, 5]) this.shot({ kind: 'add', ...since(700), games: 10, tier }, now);
    for (const phase of ['deep', 'deep2'] as const) this.pre({ kind: 'pre', phase } as Parameters<FoxScreen['pre']>[0], now);
    for (let title = 0; title < TIER.length; title++) this.pre({ kind: 'pre', phase: 'rush', step: 1 + (title % 3), title } as Parameters<FoxScreen['pre']>[0], now);
    this.held(now);
    for (const mode of ['BB', 'RB']) this.bonus(mode);
    for (const step of [1, 3]) this.battle(step, now);
    this.kept = this.plates.size;
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private place(v: FoxView, now: number): Place {
    const st = v.stage;
    if (st.kind === 'normal') this.scene = st.scene;
    if (v.mode !== 'normal' || st.kind === 'art' || st.kind === 'held') return 'stage';
    if (this.facing(st)) return 'masks';
    // the masks part where they stood; only then the walk goes on
    if (this.under && st.kind === 'normal' && this.active('part', now)) return 'masks';
    return st.kind === 'normal' || (st.kind === 'pre' && st.phase === 'pre') ? (this.scene === 1 ? 'wood' : 'street') : 'wood';
  }

  private mood(st: FoxStage): FoxScene['mood'] {
    return st.kind === 'pre' && (st.phase === 'deep' || st.phase === 'deep2') ? st.phase : st.kind === 'prep' ? 'prep' : 'dusk';
  }

  /** what the solid scene has to show: only what the screen tells already */
  private solid(v: FoxView, place: Place, now: number): FoxScene {
    const st = v.stage;
    const s: FoxScene = { place, mood: this.mood(st), shake: this.shake(now), since: now - this.stepAt, masks: null, stage: 'dance', duel: null };
    if (this.facing(st)) {
      const tint = TIER[st.title] === 'rainbow' ? `hsl(${Math.floor(now / 6) % 360}, 90%, 62%)` : TIER[st.title];
      s.masks = { ...this.masks(st, now), tint };
    } else if (place === 'masks') {
      const part = this.active('part', now)!;
      const u = clamp01((now - part.at) / part.ms);
      s.masks = { gap: 26 + ease(u) * 120, push: 1.05 - 0.05 * u, tint: '#3a3450' };
      s.since = 1e4;
    } else if (v.mode !== 'normal') s.stage = 'bonus';
    else if (st.kind === 'held') s.stage = 'held';
    else if (st.kind === 'art' && st.battle) {
      const res = this.active('battle', now) as Extract<Shot, { kind: 'battle' }> | undefined;
      const u = res ? ease((now - res.at) / 700) : 0;
      const off = CLOSE[st.battle];
      const told = st.battle === 3 && this.judge >= 0 ? (this.judge === 5 ? '#ffffff' : TIER[this.judge]) : null;
      s.stage = 'duel';
      s.duel = { white: off + (res && !res.win ? u * 120 : 0), black: off + (res?.win ? u * 120 : 0), whiteLeft: res && !res.win ? 1 - u : 1, blackLeft: res?.win ? 1 - u : 1, step: st.battle, glow: told };
    }
    return s;
  }

  /** the drum shakes the picture (mm) */
  private shake(now: number): [number, number] {
    const drum = this.active('drum', now);
    if (!drum) return [0, 0];
    const u = (now - drum.at) / drum.ms;
    return [Math.sin(u * 60) * 2.2 * (1 - u), Math.cos(u * 47) * 1.4 * (1 - u)];
  }

  private facing(st: FoxStage): st is Extract<FoxStage, { kind: 'pre' }> & { phase: 'rush' | 'shot' } {
    return st.kind === 'pre' && (st.phase === 'rush' || st.phase === 'shot');
  }

  /** each game the masks close in (0.3 s), then the shot pushes in slowly, as a held shot of the time does */
  private masks(st: Extract<FoxStage, { kind: 'pre' }>, now: number) {
    const target = st.phase === 'shot' ? 26 : [0, 70, 48, 26][st.step];
    const gap = (this.gapNow = this.gapFrom + (target - this.gapFrom) * ease((now - this.stepAt) / T.approach));
    return { gap, push: 1 + 0.05 * clamp01((now - this.stepAt) / 4000) };
  }

  private draw(now: number, v: FoxView, place: Place) {
    const g = this.g;
    const k = this.canvas.width / SCREEN_W;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    const st = v.stage;
    if (this.under) g.clearRect(0, 0, SCREEN_W, SCREEN_H);
    g.translate(...this.shake(now));
    if (!this.under) this.backdrop(place, now);
    if (st.kind === 'pre') this.pre(st, now);
    if (st.kind === 'prep' && !this.under) this.veil('rgba(10,6,30,0.35)');
    if (st.kind === 'held') this.held(now);
    if (v.mode === 'BB' || v.mode === 'RB') this.bonus(v.mode);
    if (st.kind === 'art' && st.battle && v.mode === 'normal') this.battle(st.battle, now);
    if (st.kind === 'normal' && st.fires) this.fires(st.fires, now);
    if (v.art && v.mode === 'normal' && st.kind !== 'held') this.counts(v, now);
    if (v.nav || (st.kind === 'prep' && v.playing)) this.navigation(v);
    if (this.notice >= 0 && v.mode === 'normal') this.frameGlow(this.notice, now);
    for (const s of this.shots) if (now >= s.at) this.shot(s, now);
    if (this.end && v.mode === 'normal' && !v.playing) this.summary(this.end);
    // a scene change of the normal state, or the way back from a 前兆, dissolves (0.5 s); everything else cuts
    if (this.under) return;
    const d = (now - this.dissolveAt) / T.dissolve;
    if (d < 1) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1 - d;
      g.drawImage(this.snap, 0, 0);
      g.globalAlpha = 1;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const keep = this.snap.getContext('2d')!;
    keep.clearRect(0, 0, this.snap.width, this.snap.height);
    keep.drawImage(this.canvas, 0, 0);
  }

  /** the name of a stage, slid in on a band when it begins */
  private static nameOf(st: FoxStage): string {
    if (st.kind === 'pre') return st.phase === 'deep' ? '狐の嫁入り' : st.phase === 'deep2' ? '宵宮' : st.phase === 'shot' || (st.phase === 'rush' && st.step === 1) ? '面合わせ' : '';
    if (st.kind === 'prep') return '祭りの支度';
    if (st.kind === 'art' && st.battle === 1) return '面比べ';
    return '';
  }

  /** what changes between this frame and the last: bands, the 面合わせ's steps, dissolves and amber bridges */
  private change(st: FoxStage, v: FoxView, pic: string, now: number) {
    const key = JSON.stringify(st.kind === 'pre' ? [st.phase, st.step] : st.kind === 'art' ? [st.kind, st.battle] : [st.kind]);
    const name = FoxScreen.nameOf(st);
    if (name && name !== this.shownName) this.shots.push({ kind: 'band', at: now, ms: T.bandIn + T.bandHold + T.bandOut, text: name });
    if (key !== this.shownStage) {
      if (st.kind === 'pre' && (st.phase === 'rush' || st.phase === 'shot')) {
        if (st.step <= 1) this.shots.push({ kind: 'bloom', at: now, ms: T.bloom });
        this.gapFrom = this.gapNow;
      }
      this.stepAt = now;
      const wasNormal = this.shownStage === '["normal"]' || this.shownStage.startsWith('["pre"');
      if (this.shownPic && pic !== this.shownPic && st.kind === 'normal' && wasNormal && v.mode === 'normal') this.dissolveAt = now;
    } else if (this.shownPic && pic !== this.shownPic && st.kind === 'normal') this.dissolveAt = now;
    this.shownName = name;
    this.shownStage = key;
    this.shownPic = pic;
  }

  private active(kind: Shot['kind'], now: number) {
    return this.shots.find((s) => s.kind === kind && now >= s.at);
  }

  /** without the solid scenes: the street picture stands in for every place */
  private backdrop(place: Place, now: number) {
    const g = this.g;
    const img = this.pics.get('street')!;
    if (!img.complete || !img.naturalWidth) {
      g.fillStyle = '#1a0d2a';
      g.fillRect(-5, -5, SCREEN_W + 10, SCREEN_H + 10);
      return;
    }
    // cover the screen, 6% larger, drifting sideways over 40 s
    const s = Math.max(SCREEN_W / img.naturalWidth, SCREEN_H / img.naturalHeight) * 1.06;
    const w = img.naturalWidth * s;
    const h = img.naturalHeight * s;
    const dx = (Math.sin((now / 40000) * Math.PI * 2) * (w - SCREEN_W)) / 2;
    g.drawImage(img, (SCREEN_W - w) / 2 + dx, (SCREEN_H - h) / 2, w, h);
    if (STAND_IN[place]) this.veil(STAND_IN[place]);
  }

  private veil(color: string) {
    this.g.fillStyle = color;
    this.g.fillRect(-5, -5, SCREEN_W + 10, SCREEN_H + 10);
  }

  /** the paint of an expectation colour from `x0` to `x1` */
  private fill(tier: number, x0: number, x1: number): string | CanvasGradient {
    const c = TIER[tier];
    if (c !== 'rainbow' && tier !== 4) return c;
    const gr = this.g.createLinearGradient(x0, 0, x1, 0);
    const band = c === 'rainbow' ? RAINBOW : ['#ffe9a0', '#ffb81c', '#fff1b8'];
    band.forEach((k, i) => gr.addColorStop(i / (band.length - 1), k));
    return gr;
  }

  /** what a title of this expectation is made of */
  private static metal(tier: number): string {
    return tier === 4 ? 'gold' : TIER[tier];
  }

  /**
   * Text in mm, cut like a block: a face in three flat bands of light, a bright and a dark edge, and its thickness below.
   * `fill` = 'gold', 'rainbow' or a colour. Each word is made once and then drawn as a picture; `grow` only scales it.
   */
  private text(s: string, x: number, y: number, size: number, opt: { font?: string; fill?: string; align?: 'center' | 'left'; line?: number; base?: 'middle' | 'alphabetic'; grow?: number } = {}) {
    const key = [s, size, opt.font, opt.fill, opt.line, opt.base].join('|');
    let p = this.plates.get(key);
    if (!p) {
      p = this.plate(s, size, opt.font ?? BRUSH, opt.fill ?? '#f3efe4', opt.line ?? size * 0.16, opt.base ?? 'middle');
      // figures change every game: the oldest words go, but for those made before play
      if (this.plates.size > this.kept + 60) this.plates.delete([...this.plates.keys()][this.kept]);
      this.plates.set(key, p);
    }
    const g = this.g;
    const k = opt.grow ?? 1;
    const at = opt.align === 'left' ? 0 : p.w / 2;
    g.drawImage(p.c, x - (at + p.m) * k, y - p.up * k, (p.c.width / p.k) * k, (p.c.height / p.k) * k);
  }

  /** how many of `plates` were made before play (`ready`) */
  private kept = 0;
  private readonly plates = new Map<string, { c: HTMLCanvasElement; k: number; w: number; m: number; up: number }>();

  /** one word as a picture: `m` = its margin, `up` = where its line lies below the top edge, `w` = its width (all mm) */
  private plate(s: string, size: number, face: string, fill: string, line: number, base: 'middle' | 'alphabetic') {
    const k = this.canvas.width / SCREEN_W;
    const font = `${size}px ${face}`;
    this.g.font = font;
    const w = this.g.measureText(s).width;
    const deep = line > 0.1 ? size * 0.075 : 0;
    const m = line + deep + 1;
    const top = base === 'middle' ? size * 0.5 : size * 0.8;
    const up = m + size * 0.12 + top;
    const make = () => {
      const c = document.createElement('canvas');
      c.width = Math.ceil((w + 2 * m) * k);
      c.height = Math.ceil((up + size * 1.25 - top + m) * k);
      // like the screen's own canvas: a picture on the GPU would be fetched back when it is first drawn there
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.scale(k, k);
      g.font = font;
      g.textBaseline = base;
      g.lineJoin = 'round';
      return { c, g };
    };
    const { c, g } = make();
    if (deep) {
      // the thickness, away from the light, in wine red inside a line of ink
      for (const [color, wide] of [['#12040a', line], ['#6e1420', line * 0.5]] as const) {
        g.strokeStyle = color;
        g.lineWidth = wide;
        for (let d = deep; d > 0; d -= 0.8 / k) g.strokeText(s, m + d * 0.3, up + d);
      }
    }
    g.strokeStyle = '#1b0a14';
    g.lineWidth = line * (deep ? 0.8 : 1);
    g.strokeText(s, m, up);
    const lit = make();
    const paint = lit.g.createLinearGradient(m, up - top, m + (fill === 'rainbow' ? w : size * 0.12), fill === 'rainbow' ? up - top : up - top + size);
    if (fill === 'rainbow') RAINBOW.forEach((x, i) => paint.addColorStop(i / (RAINBOW.length - 1), x));
    else {
      const [a, b, d] = !deep ? [fill, fill, fill] : fill === 'gold' ? ['#fff0b0', '#ffc02a', '#f0860f'] : [mix(fill, '#ffffff', 0.45), fill, mix(fill, '#5a2030', 0.3)];
      [[0, a], [0.4, a], [0.42, b], [0.7, b], [0.72, d], [1, d]].forEach(([u, x]) => paint.addColorStop(u as number, x as string));
    }
    lit.g.fillStyle = paint;
    lit.g.fillText(s, m, up);
    g.drawImage(lit.c, 0, 0, lit.c.width / k, lit.c.height / k);
    if (deep) {
      // a bright edge toward the light and a dark one away from it
      const e = Math.max(0.35, size * 0.022);
      for (const [dir, color] of [[1, 'rgba(255,252,232,0.9)'], [-1, 'rgba(110,30,10,0.45)']] as const) {
        const edge = make();
        edge.g.fillStyle = color;
        edge.g.fillText(s, m, up);
        edge.g.globalCompositeOperation = 'destination-out';
        edge.g.fillStyle = '#000';
        edge.g.fillText(s, m + e * 0.6 * dir, up + e * dir);
        g.drawImage(edge.c, 0, 0, edge.c.width / k, edge.c.height / k);
      }
    }
    return { c, k, w, m, up };
  }

  /** pictures scaled once to the size they are drawn at (scaling a large picture every frame is slow on phones) */
  private readonly scaled = new Map<string, HTMLCanvasElement>();

  private image(p: Picture, cx: number, cy: number, h: number, alpha = 1) {
    const img = this.pics.get(p)!;
    if (!img.complete || !img.naturalWidth) return;
    const w = (img.naturalWidth / img.naturalHeight) * h;
    const k = this.canvas.width / SCREEN_W;
    const key = `${p}:${Math.round(h * k)}`;
    let c = this.scaled.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0, c.width, c.height);
      this.scaled.set(key, c);
    }
    const g = this.g;
    g.globalAlpha = alpha;
    g.drawImage(c, cx - w / 2, cy - h / 2, w, h);
    g.globalAlpha = 1;
  }

  /** 前兆: the procession of lights, the upper stage's red, and the 3-game 面合わせ */
  private pre(st: Extract<FoxStage, { kind: 'pre' }>, now: number) {
    if (st.phase === 'pre') return;
    if (st.phase === 'deep' || st.phase === 'deep2') {
      if (!this.under) this.veil(st.phase === 'deep2' ? 'rgba(120,10,20,0.38)' : 'rgba(8,10,40,0.42)');
      // fox fires walking in a line from the back of the forest (狐の嫁入り)
      for (let i = 0; i < (this.under ? 0 : 9); i++) {
        const u = ((now / 9000 + i / 9) % 1);
        const x = 40 + u * 140;
        const y = 92 - Math.sin(u * Math.PI) * 18 + Math.sin(now / 400 + i) * 1.2;
        this.orb(x, y, 3 + u * 3, st.phase === 'deep2' ? '#ff6a3a' : '#7fd7ff', 0.5 + 0.5 * Math.sin(now / 200 + i * 2));
      }
      this.vertical(st.phase === 'deep2' ? '宵宮' : '狐の嫁入り', 192, 16, 14, st.phase === 'deep2' ? '#ffcf6a' : '#f3efe4');
      return;
    }
    // 面合わせ: the white and the black mask come closer each game
    if (!this.under) {
      this.veil('rgba(10,4,20,0.55)');
      const { gap, push } = this.masks(st, now);
      const bob = Math.sin(now / 500) * 1.5;
      this.image('mask-white', SCREEN_W / 2 - gap * push, 78 + bob, 70 * push);
      this.image('mask-black', SCREEN_W / 2 + gap * push, 78 - bob, 70 * push);
    }
    // the round face: the brush face's わ reads as ち
    this.text('面合わせ', SCREEN_W / 2, 22, 20, { font: ROUND, fill: FoxScreen.metal(st.title) });
    if (st.phase === 'rush') this.text(STEP_KANJI[st.step], 18, 22, 16, { fill: '#f3efe4' });
  }

  private vertical(s: string, x: number, y: number, size: number, fill: string) {
    [...s].forEach((c, i) => this.text(c, x, y + i * size * 1.05, size, { fill }));
  }

  private orb(x: number, y: number, r: number, color: string, a: number) {
    const g = this.g;
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.4);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.25, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gr;
    g.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  /** a bonus waiting to be lined up */
  private held(now: number) {
    const g = this.g;
    const gr = g.createRadialGradient(105, 78, 10, 105, 78, 120);
    gr.addColorStop(0, 'rgba(255,230,150,0.55)');
    gr.addColorStop(1, 'rgba(120,20,10,0.6)');
    g.fillStyle = gr;
    if (!this.under) g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const s = 1 + Math.sin(now / 350) * 0.03;
    this.text('大当り', SCREEN_W / 2, 66, 46, { fill: 'gold', grow: s });
    this.text('揃えよ', SCREEN_W / 2, 118, 16, { fill: '#fff4d8' });
  }

  private bonus(mode: string) {
    if (!this.under) this.veil('rgba(40,0,10,0.25)');
    this.text(mode === 'BB' ? '大祭' : '小祭', SCREEN_W / 2, 30, 30, { fill: 'gold' });
  }

  /** the battle 面比べ: white (left) against black (right) */
  private battle(step: number, now: number) {
    const g = this.g;
    if (!this.under) this.veil('rgba(10,4,24,0.45)');
    const res = this.active('battle', now) as Extract<Shot, { kind: 'battle' }> | undefined;
    const u = res ? ease((now - res.at) / 700) : 0;
    const close = CLOSE[step];
    const sway = Math.sin(now / 600) * 2;
    if (step === 3 && this.judge >= 0) {
      const x = SCREEN_W / 2;
      const gr = g.createRadialGradient(x, 85, 5, x, 85, 80);
      const c = this.judge === 5 ? '#ffffff' : TIER[this.judge];
      gr.addColorStop(0, c);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.55;
      g.fillStyle = gr;
      if (!this.under) g.fillRect(0, 0, SCREEN_W, SCREEN_H);
      g.globalAlpha = 1;
      // the colour also runs round the edge, to read on the red stage
      this.frameGlow(this.judge, now);
    }
    const wx = SCREEN_W / 2 - close + sway - (res && !res.win ? u * 120 : 0);
    const bx = SCREEN_W / 2 + close - sway + (res && res.win ? u * 120 : 0);
    if (!this.under) {
      this.image('dancer-black', bx, 92, 122, res && res.win ? 1 - u : 1);
      this.image('dancer-white', wx, 92, 122, res && !res.win ? 1 - u : 1);
    }
    // the name comes on a band when the battle begins (change); the last game says 決着
    if (!res && step === 3) this.text('決着', SCREEN_W / 2, 92, 20, { fill: '#f3efe4' });
    if (step === 1 && !res) this.text('VS', SCREEN_W / 2, 92, 20, { font: ROUND, fill: 'gold' });
  }

  private fires(n: number, now: number) {
    for (let i = 0; i < n; i++) {
      const x = SCREEN_W / 2 + (i - (n - 1) / 2) * 16;
      this.orb(x, 18 + Math.sin(now / 450 + i * 1.7) * 2, 3.2, '#8fe0ff', 0.75 + 0.25 * Math.sin(now / 300 + i));
    }
  }

  /** hanging lanterns with the counts: games left at the top left, medals won at the top right */
  private counts(v: FoxView, now: number) {
    const a = v.art!;
    const prep = a.state === 'prep';
    this.lantern(28, now, prep ? '支度' : '残り', prep ? '' : String(a.left), 'G');
    this.lantern(SCREEN_W - 28, now + 700, '獲得', String(a.net), '枚');
    if (!prep && a.set > 0) this.text(`第${a.set}幕`, 56, 10, 7, { font: BRUSH, align: 'left', fill: '#f3efe4' });
    // the band at the foot, 19 mm
    const g = this.g;
    g.fillStyle = 'rgba(14,6,24,0.72)';
    g.fillRect(0, SCREEN_H - 19, SCREEN_W, 19);
    this.text(prep ? '祭りの支度' : '狐宵祭', SCREEN_W / 2, SCREEN_H - 9.5, 10, { fill: prep ? '#f3efe4' : 'gold' });
  }

  private lantern(cx: number, now: number, label: string, value: string, unit: string) {
    const g = this.g;
    const sway = this.active('lantern', now) ? 0.12 : 0.03;
    g.save();
    g.translate(cx, 0);
    g.rotate(Math.sin(now / 900) * sway);
    g.strokeStyle = '#2a1408';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 5);
    g.stroke();
    // wide enough for three digits and the unit
    const w = 48;
    const h = 40;
    const y = 5 + h / 2 + 3;
    const body = g.createRadialGradient(0, y, 3, 0, y, w * 0.7);
    const tint = this.lamp === 'red' ? ['#fff0c0', '#ff4a2a', '#8a0f08'] : this.lamp === 'blue' ? ['#e8f6ff', '#3aa0ff', '#0b2a6a'] : ['#fff3c8', '#ff8a2a', '#9a2a0c'];
    tint.forEach((c, i) => body.addColorStop(i / 2, c));
    g.fillStyle = '#1b0a06';
    g.fillRect(-w * 0.32, 5, w * 0.64, 3.5);
    g.fillRect(-w * 0.32, y + h / 2 - 0.5, w * 0.64, 3.5);
    g.beginPath();
    g.ellipse(0, y, w / 2, h / 2, 0, 0, Math.PI * 2);
    g.fillStyle = body;
    g.fill();
    g.strokeStyle = 'rgba(90,20,6,0.55)';
    g.lineWidth = 0.6;
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.ellipse(0, y + (i * h) / 8, (w / 2) * Math.sqrt(1 - (i / 4) ** 2), 1.2, 0, 0, Math.PI * 2);
      g.stroke();
    }
    this.text(label, 0, y - 11, 6.4, { fill: '#2a0c04', line: 0.01 });
    // the number 13 mm high, the unit at 0.64
    const size = 13 / 0.72;
    if (value) {
      g.font = `${size}px ${ROUND}`;
      const nw = g.measureText(value).width;
      g.font = `${size * 0.64}px ${ROUND}`;
      const uw = g.measureText(unit).width;
      const x0 = -(nw + uw) / 2;
      this.text(value, x0, y + 9, size, { font: ROUND, align: 'left', base: 'alphabetic', fill: '#fffdf2', line: size * 0.14 });
      this.text(unit, x0 + nw, y + 9, size * 0.64, { font: ROUND, align: 'left', base: 'alphabetic', fill: '#fffdf2', line: size * 0.1 });
    }
    g.restore();
  }

  /** three circles at mid height: the next one large (50 mm) and gold, the rest 30 mm; "？" while the order is not told */
  private navigation(v: FoxView) {
    const g = this.g;
    const next = v.nav ? Math.min(...v.nav.filter((_, r) => !v.stopped[r])) : 0;
    for (let r = 0; r < 3; r++) {
      const x = SCREEN_W / 2 + (r - 1) * 62;
      const y = 84;
      const n = v.nav ? v.nav[r] : 0;
      const big = v.nav ? n === next && !v.stopped[r] : false;
      const done = v.nav ? v.stopped[r] : false;
      const d = big ? 50 : 30;
      g.globalAlpha = done ? 0.35 : 1;
      g.beginPath();
      g.arc(x, y, d / 2, 0, Math.PI * 2);
      const face = g.createRadialGradient(x, y - d * 0.15, 2, x, y, d / 2);
      face.addColorStop(0, big ? '#fff6d0' : '#fdfbf4');
      face.addColorStop(1, big ? '#ffb21c' : '#d8cfc0');
      g.fillStyle = face;
      g.fill();
      g.lineWidth = big ? 3 : 2;
      g.strokeStyle = big ? '#b0150c' : '#5a2a1a';
      g.stroke();
      this.text(n ? String(n) : '？', x, y + d * 0.04, d * 0.62, { font: ROUND, fill: big ? '#b0150c' : '#3a1a10', line: d * 0.06 });
      g.globalAlpha = 1;
    }
  }

  private frameGlow(tier: number, now: number) {
    const g = this.g;
    g.lineWidth = 5 + Math.sin(now / 120) * 1.2;
    g.strokeStyle = this.fill(tier, 0, SCREEN_W);
    g.strokeRect(2.5, 2.5, SCREEN_W - 5, SCREEN_H - 5);
  }

  private shot(s: Shot, now: number) {
    const g = this.g;
    const u = (now - s.at) / s.ms;
    const fade = u > 0.85 ? (1 - u) / 0.15 : 1;
    if (s.kind === 'cut') {
      // the white mask flies in over rays of the expectation colour in 0.2 s, holds, and goes by a cut
      const x = SCREEN_W / 2 + (1 - ease((now - s.at) / T.cutIn)) * 150;
      const fade = 1;
      g.save();
      g.globalAlpha = fade;
      g.translate(x, 80);
      const c = this.fill(s.tier, -100, 100);
      for (let i = 0; i < 16; i++) {
        g.rotate(Math.PI / 8);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(140, -9);
        g.lineTo(140, 9);
        g.closePath();
        g.fillStyle = c;
        g.globalAlpha = fade * (i % 2 ? 0.35 : 0.7);
        g.fill();
      }
      g.restore();
      this.image('mask-white', x, 80, 96, fade);
      g.globalAlpha = 1;
    } else if (s.kind === 'dark') {
      this.veil(`rgba(0,0,0,${0.82 * Math.sin(Math.PI * clamp01(u))})`);
      if (u > 0.3 && u < 0.8) this.orb(SCREEN_W / 2, 70, 4, '#ffd36a', 1);
    } else if (s.kind === 'drum') {
      for (let i = 0; i < 3; i++) {
        const r = ((u * 3 + i / 3) % 1) * 90;
        g.globalAlpha = (1 - r / 90) * 0.6;
        g.strokeStyle = '#ffcf6a';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(SCREEN_W / 2, SCREEN_H / 2, r, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    } else if (s.kind === 'lantern') {
      for (let i = 0; i < 3; i++) {
        const drop = ease(u * 3) * 30;
        g.save();
        g.translate(45 + i * 60, drop - 22);
        g.rotate(Math.sin(now / 160 + i) * 0.25 * (1 - u));
        const gr = g.createRadialGradient(0, 0, 1, 0, 0, 10);
        gr.addColorStop(0, '#fff3c8');
        gr.addColorStop(1, '#e2501c');
        g.globalAlpha = fade;
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(0, 0, 8, 10, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.globalAlpha = 1;
    } else if (s.kind === 'flash') {
      // an amber sweep, not a white flash (the one white flash belongs to the biggest moment of machine #2)
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = `rgba(255,120,40,${0.6 * (1 - clamp01(u))})`;
      g.fillRect(0, 0, SCREEN_W, SCREEN_H);
      g.globalCompositeOperation = 'source-over';
    } else if (s.kind === 'title') {
      this.title(s, now);
    } else if (s.kind === 'add') {
      // the number 77 mm high, "+" 0.64 and "G" 0.5 of it, side by side on one baseline
      // lands from large within 0.15 s, holds 1 s, blown away in 0.15 s
      const t = now - s.at;
      const gr = g.createRadialGradient(105, 90, 10, 105, 90, 110);
      gr.addColorStop(0, 'rgba(255,170,40,0.7)');
      gr.addColorStop(1, 'rgba(120,10,0,0.5)');
      g.fillStyle = gr;
      g.fillRect(0, 0, SCREEN_W, SCREEN_H);
      const grow = 1 + 0.8 * (1 - ease(t / T.land));
      const size = 77 / 0.72;
      const num = String(s.games);
      g.font = `${size}px ${ROUND}`;
      const nw = g.measureText(num).width * 0.92 * grow;
      g.font = `${size * 0.64}px ${ROUND}`;
      const pw = g.measureText('+').width * grow;
      g.font = `${size * 0.5}px ${ROUND}`;
      const gw = g.measureText('G').width * grow;
      let x = (SCREEN_W - (pw + nw + gw)) / 2;
      const base = 118;
      const fill = FoxScreen.metal(s.tier === 5 ? 5 : 4);
      this.text('+', x, base, size * 0.64, { font: ROUND, align: 'left', base: 'alphabetic', fill, grow });
      x += pw;
      this.text(num, x, base, size, { font: ROUND, align: 'left', base: 'alphabetic', fill, grow });
      x += nw;
      this.text('G', x, base, size * 0.5, { font: ROUND, align: 'left', base: 'alphabetic', fill, grow });
      // a small word joins half a second after the landing
      if (t > T.land + 500) this.text('上乗せ', SCREEN_W - 30, 136, 10, { fill: '#fff4d8' });
      if (t > s.ms - T.addOut) this.amber(1 - (s.ms - t) / T.addOut);
      g.globalAlpha = 1;
    } else if (s.kind === 'band') {
      // slides in from the right, holds, slides out to the left
      const t = now - s.at;
      const x = t < T.bandIn ? (1 - ease(t / T.bandIn)) * SCREEN_W : t > T.bandIn + T.bandHold ? -ease((t - T.bandIn - T.bandHold) / T.bandOut) * SCREEN_W : 0;
      g.fillStyle = 'rgba(14,6,24,0.78)';
      g.fillRect(x, 58, SCREEN_W, 30);
      g.fillStyle = '#c9974a';
      g.fillRect(x, 58, SCREEN_W, 1.2);
      g.fillRect(x, 86.8, SCREEN_W, 1.2);
      // the brush face's わ reads as ち: names with it take the round face
      this.text(s.text, x + SCREEN_W / 2, 73, 18, { font: s.text.includes('わ') ? ROUND : BRUSH, fill: 'gold' });
    } else if (s.kind === 'bloom') {
      // an amber bridge into a big moment (white is kept for machine #2's one flash)
      this.amber(1 - u);
    } else if (s.kind === 'part' && !this.under) {
      // the masks pull apart and the dark comes back
      g.globalAlpha = 1 - clamp01(u);
      const gap = 26 + ease(u) * 120;
      this.image('mask-white', SCREEN_W / 2 - gap, 78, 70, 1 - clamp01(u));
      this.image('mask-black', SCREEN_W / 2 + gap, 78, 70, 1 - clamp01(u));
      g.globalAlpha = 1;
    }
  }

  /** an amber wash over everything, `a` 0..1 */
  private amber(a: number) {
    const g = this.g;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(255,150,50,${0.75 * clamp01(a)})`;
    g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    g.globalCompositeOperation = 'source-over';
  }

  /** a big title: light gathers, the letters come one by one, it holds, and is blown away in amber */
  private title(s: Extract<Shot, { kind: 'title' }>, now: number) {
    const g = this.g;
    const t = now - s.at;
    this.veil('rgba(20,4,12,0.55)');
    if (t < T.gather + 200) {
      // streaks drawn in from the edges to the middle
      const u = clamp01(t / T.gather);
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = `rgba(255,190,90,${0.8 * (1 - Math.max(0, u - 0.8) * 5)})`;
      g.lineWidth = 1.4;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + 0.3;
        const r0 = 130 * (1 - u) + 6;
        g.beginPath();
        g.moveTo(SCREEN_W / 2 + Math.cos(a) * (r0 + 40), 70 + Math.sin(a) * (r0 + 40));
        g.lineTo(SCREEN_W / 2 + Math.cos(a) * r0, 70 + Math.sin(a) * r0);
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
    }
    const chars = [...s.text];
    const size = 40;
    g.font = `${size}px ${BRUSH}`;
    const widths = chars.map((c) => g.measureText(c).width);
    let x = SCREEN_W / 2 - widths.reduce((a, b) => a + b, 0) / 2;
    const fill = FoxScreen.metal(s.tier);
    chars.forEach((c, i) => {
      const t0 = t - T.gather - i * T.letter;
      if (t0 >= 0) {
        // each letter slams down from 1.6 times its size in 0.1 s
        const k = 1 + 0.6 * (1 - ease(t0 / 100));
        this.text(c, x + widths[i] / 2, 70, size, { fill, grow: k });
      }
      x += widths[i];
    });
    const done = T.gather + chars.length * T.letter;
    if (s.sub && t > done) this.text(s.sub, SCREEN_W / 2, 112, 18, { font: s.sub === 'ART' ? ROUND : BRUSH, fill: '#fff4d8' });
    if (t > s.ms - T.blow) this.amber((t - (s.ms - T.blow)) / T.blow);
  }

  private summary(e: { sets: number; games: number; net: number }) {
    const g = this.g;
    g.fillStyle = 'rgba(14,6,24,0.72)';
    g.fillRect(30, 46, 150, 66);
    this.text('終幕', SCREEN_W / 2, 60, 16, { fill: '#f3efe4' });
    this.text(`${e.sets}幕　${e.games}G　${e.net >= 0 ? '+' : ''}${e.net}枚`, SCREEN_W / 2, 92, 13, { font: ROUND, fill: 'gold' });
  }
}
